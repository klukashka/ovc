package bank

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/library"
)

type Pick struct {
	Bank domain.BankKind
	Task domain.EntityID
}

type TemplatePicks struct {
	Version int64
	Picks   []Pick
}

type SharedCopy struct {
	Bookmark bool
	Folder   *domain.FolderID
}

type BlockToBank struct {
	Title  string
	Folder *domain.FolderID
	Place  domain.BankPlace
}

type copiedLink struct {
	block      domain.EntityID
	sharedTask domain.SharedTaskID
	key        *domain.BankCopyKey
}

type copiedBlocks struct {
	blocks      []domain.TemplateBlock
	links       []copiedLink
	attachments []domain.AttachmentID
	materials   []domain.MaterialID
}

type ownSource struct {
	blocks []domain.TemplateBlock
	links  []repositories.BankItemLink
	keys   []repositories.BankItemKey
}

func tooMany() error {
	return validationOf([]domain.FieldIssue{{Path: "body", Code: domain.FieldTooMany}})
}

func (s *Service) copyBlock(block domain.TemplateBlock) (domain.TemplateBlock, domain.EntityID, map[string]string, error) {
	copied := block
	id, err := core.NewID[domain.EntityID](s.deps.Random)
	if err != nil {
		return domain.TemplateBlock{}, domain.EntityID{}, nil, err
	}
	copied.ID = id.String()
	options := map[string]string{}
	if block.Options != nil {
		renamed := make([]domain.TemplateOption, 0, len(*block.Options))
		for _, option := range *block.Options {
			optionID, err := core.NewID[domain.EntityID](s.deps.Random)
			if err != nil {
				return domain.TemplateBlock{}, domain.EntityID{}, nil, err
			}
			options[option.ID] = optionID.String()
			option.ID = optionID.String()
			renamed = append(renamed, option)
		}
		copied.Options = &renamed
	}
	return copied, id, options, nil
}

func (c *copiedBlocks) collectFiles(block domain.TemplateBlock) {
	if block.ImageIDs != nil {
		for _, image := range *block.ImageIDs {
			if attachment, valid := domain.ParseUUID[domain.AttachmentID](image); valid && !slices.Contains(c.attachments, attachment) {
				c.attachments = append(c.attachments, attachment)
			}
		}
	}
	if block.ResourceIDs != nil {
		for _, image := range *block.ResourceIDs {
			if attachment, valid := domain.ParseUUID[domain.AttachmentID](image); valid && !slices.Contains(c.attachments, attachment) {
				c.attachments = append(c.attachments, attachment)
			}
		}
	}
	if block.MaterialID != nil {
		if material, valid := domain.ParseUUID[domain.MaterialID](*block.MaterialID); valid && !slices.Contains(c.materials, material) {
			c.materials = append(c.materials, material)
		}
	}
}

func (s *Service) copyShared(into *copiedBlocks, task domain.SharedTaskID, blocks []domain.TemplateBlock) error {
	for _, block := range blocks {
		copied, id, _, err := s.copyBlock(block)
		if err != nil {
			return err
		}
		link := copiedLink{block: id, sharedTask: task}
		if key, keyed := domain.BankCopyKeyOf(copied); keyed {
			link.key = &key
		}
		into.blocks = append(into.blocks, copied)
		into.links = append(into.links, link)
		into.collectFiles(copied)
	}
	return nil
}

func (s *Service) copyOwn(into *copiedBlocks, source ownSource) error {
	for _, block := range source.blocks {
		copied, id, options, err := s.copyBlock(block)
		if err != nil {
			return err
		}
		into.blocks = append(into.blocks, copied)
		into.collectFiles(copied)
		link, linked, err := linkOfCopy(source, block.ID, id, options)
		if err != nil {
			return err
		}
		if linked {
			into.links = append(into.links, link)
		}
	}
	return nil
}

func linkOfCopy(source ownSource, original string, copiedID domain.EntityID, options map[string]string) (copiedLink, bool, error) {
	block, valid := domain.ParseUUID[domain.EntityID](original)
	if !valid {
		return copiedLink{}, false, nil
	}
	held, found := linkOf(source.links, block)
	if !found || held.RemovedAt != nil {
		return copiedLink{}, false, nil
	}
	link := copiedLink{block: copiedID, sharedTask: held.SharedTask}
	index := slices.IndexFunc(source.keys, func(key repositories.BankItemKey) bool { return key.Block == block })
	if index < 0 {
		return link, true, nil
	}
	var stored domain.BankCopyKey
	if err := json.Unmarshal(source.keys[index].Key, &stored); err != nil {
		return copiedLink{}, false, fmt.Errorf("decode a stored bank copy key: %w", err)
	}
	remapped := stored.Remapped(options)
	link.key = &remapped
	return link, true, nil
}

func newLinksOf(links []copiedLink) ([]repositories.NewBankLink, error) {
	created := make([]repositories.NewBankLink, 0, len(links))
	for _, link := range links {
		row := repositories.NewBankLink{Block: link.block, SharedTask: link.sharedTask}
		if link.key != nil {
			canonical, err := link.key.Canonical()
			if err != nil {
				return nil, err
			}
			fingerprint, err := link.key.Fingerprint()
			if err != nil {
				return nil, err
			}
			row.Key, row.Fingerprint = canonical, fingerprint
		}
		created = append(created, row)
	}
	return created, nil
}

func (s *Service) copiedReferences(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, copied copiedBlocks, existing []domain.AttachmentID,
) ([]domain.AttachmentID, error) {
	wanted := slices.Clone(copied.attachments)
	rows, err := repos.Library.TemplateBlockMaterials(ctx, tutor, copied.materials)
	if err != nil {
		return nil, err
	}
	for _, material := range copied.materials {
		index := slices.IndexFunc(rows, func(row repositories.TemplateBlockMaterial) bool { return row.ID == material })
		if index < 0 || (rows[index].Deleted && !slices.Contains(existing, rows[index].AttachmentID)) {
			return nil, library.ErrNotFound
		}
		if !slices.Contains(wanted, rows[index].AttachmentID) {
			wanted = append(wanted, rows[index].AttachmentID)
		}
	}
	added := make([]domain.AttachmentID, 0, len(wanted))
	for _, attachment := range wanted {
		if !slices.Contains(existing, attachment) {
			added = append(added, attachment)
		}
	}
	return added, nil
}

func (s *Service) ownSourceOf(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, id domain.BankTaskID) (ownSource, error) {
	row, err := repos.Bank.LiveTask(ctx, tutor, id)
	if errors.Is(err, repositories.ErrNotFound) {
		return ownSource{}, library.ErrNotFound
	}
	if err != nil {
		return ownSource{}, err
	}
	blocks, err := storedBlocks(row.Blocks)
	if err != nil {
		return ownSource{}, err
	}
	links, err := repos.Bank.ItemLinks(ctx, taskLinkItem(id))
	if err != nil {
		return ownSource{}, err
	}
	keys, err := repos.Bank.ItemCopyKeys(ctx, taskLinkItem(id))
	if err != nil {
		return ownSource{}, err
	}
	return ownSource{blocks: blocks, links: links, keys: keys}, nil
}

func liveLinkedTasks(links []repositories.BankItemLink) []domain.SharedTaskID {
	tasks := []domain.SharedTaskID{}
	for _, link := range links {
		if link.RemovedAt == nil {
			tasks = append(tasks, link.SharedTask)
		}
	}
	return tasks
}

func sortedDistinct(tasks []domain.SharedTaskID) []domain.SharedTaskID {
	distinct := slices.Clone(tasks)
	slices.SortFunc(distinct, func(left domain.SharedTaskID, right domain.SharedTaskID) int { return bytes.Compare(left[:], right[:]) })
	return slices.Compact(distinct)
}

type lockedShared struct {
	content map[domain.SharedTaskID]repositories.SharedTaskCopyRow
}

func lockSharedSources(
	ctx context.Context, repos repositories.Repositories, picked []domain.SharedTaskID, held []domain.SharedTaskID,
) (lockedShared, error) {
	states, err := repos.Bank.LockSharedTaskStates(ctx, sortedDistinct(append(slices.Clone(picked), held...)))
	if err != nil {
		return lockedShared{}, err
	}
	for _, task := range picked {
		index := slices.IndexFunc(states, func(state repositories.SharedTaskLockState) bool { return state.ID == task })
		if index < 0 || states[index].State != domain.SharedTaskListed {
			return lockedShared{}, library.ErrNotFound
		}
	}
	rows, err := repos.Bank.LockSharedTasksForCopy(ctx, sortedDistinct(picked))
	if err != nil {
		return lockedShared{}, err
	}
	content := make(map[domain.SharedTaskID]repositories.SharedTaskCopyRow, len(rows))
	for _, row := range rows {
		content[row.ID] = row
	}
	return lockedShared{content: content}, nil
}

func (s *Service) PickIntoTemplate(ctx context.Context, actor domain.TutorActor, id domain.TemplateID, request TemplatePicks) (library.Template, error) {
	tutor := actor.UserID
	if len(request.Picks) == 0 {
		return library.Template{}, validationOf([]domain.FieldIssue{{Path: "body.picks", Code: domain.FieldRequired}})
	}
	if len(request.Picks) > domain.BankPicksMax {
		return library.Template{}, validationOf([]domain.FieldIssue{{Path: "body.picks", Code: domain.FieldTooMany}})
	}
	var result library.Template
	var copied copiedBlocks
	err := s.write(ctx, actor, func(repos repositories.Repositories, now time.Time) error {
		state, err := repos.Library.LockTemplate(ctx, tutor, id)
		if errors.Is(err, repositories.ErrNotFound) || (err == nil && state.DeletedAt != nil) {
			return library.ErrNotFound
		}
		if err != nil {
			return err
		}
		row, err := repos.Library.LiveTemplate(ctx, tutor, id)
		if err != nil {
			return err
		}
		existing, err := storedBlocks(row.Blocks)
		if err != nil {
			return err
		}
		var picked, held []domain.SharedTaskID
		owned := map[domain.BankTaskID]ownSource{}
		for _, pick := range request.Picks {
			switch pick.Bank {
			case domain.BankShared:
				picked = append(picked, domain.SharedTaskID(pick.Task))
			case domain.BankOwn:
				task := domain.BankTaskID(pick.Task)
				if _, loaded := owned[task]; loaded {
					continue
				}
				source, err := s.ownSourceOf(ctx, repos, tutor, task)
				if err != nil {
					return err
				}
				owned[task] = source
				held = append(held, liveLinkedTasks(source.links)...)
			}
		}
		shared, err := lockSharedSources(ctx, repos, picked, held)
		if err != nil {
			return err
		}
		if state.Version != request.Version {
			return library.ErrConflict
		}
		if err := refuseLegallyTakenDown(ctx, repos, held); err != nil {
			return err
		}
		for _, pick := range request.Picks {
			if pick.Bank == domain.BankShared {
				task := domain.SharedTaskID(pick.Task)
				blocks, err := storedBlocks(shared.content[task].Blocks)
				if err != nil {
					return err
				}
				if err := s.copyShared(&copied, task, blocks); err != nil {
					return err
				}
				continue
			}
			if err := s.copyOwn(&copied, owned[domain.BankTaskID(pick.Task)]); err != nil {
				return err
			}
		}
		combined := append(slices.Clone(existing), copied.blocks...)
		if len(combined) > domain.TemplateMaxBlocks {
			return tooMany()
		}
		prepared, err := library.PrepareContent(row.Title, combined)
		if err != nil {
			return err
		}
		if prepared.Content.BlocksBytes > domain.BankCopyMaxBlockBytes {
			return tooMany()
		}
		if err := s.deps.Library.RefuseBeyondTemplateBudget(ctx, repos, tutor, id, prepared.Content.BlocksBytes); err != nil {
			return err
		}
		references, err := repos.Library.TemplateReferences(ctx, id)
		if err != nil {
			return err
		}
		added, err := s.copiedReferences(ctx, repos, tutor, copied, references)
		if err != nil {
			return err
		}
		saveID, err := core.NewID[domain.TemplateSaveID](s.deps.Random)
		if err != nil {
			return err
		}
		if _, err := repos.Library.SaveTemplate(ctx, repositories.TemplateSave{
			ID: id, Tutor: tutor, SaveID: saveID, Content: prepared.Content, Now: now,
		}); err != nil {
			return err
		}
		links, err := newLinksOf(copied.links)
		if err != nil {
			return err
		}
		if err := repos.Bank.CreateLinks(ctx, library.TemplateLinkItem(id), tutor, links, now); err != nil {
			return err
		}
		if err := repos.Library.AddTemplateReferences(ctx, id, added, now); err != nil {
			return err
		}
		result, err = s.deps.Library.TemplateRead(ctx, repos, tutor, id, now)
		if err != nil {
			return err
		}
		repos.AfterCommit(ctx, func(ctx context.Context) {
			s.logCopied(ctx, tutor, slog.String("template_id", id.String()), sourceOfPicks(request.Picks), domain.BankCopyTargetTemplate,
				len(request.Picks), len(copied.blocks), len(copied.links))
			s.deps.Library.LogTemplateReferencesAdded(ctx, added)
		})
		return nil
	})
	return result, err
}

func sourceOfPicks(picks []Pick) string {
	if slices.ContainsFunc(picks, func(pick Pick) bool { return pick.Bank == domain.BankShared }) {
		return domain.BankCopySourceShared
	}
	return domain.BankCopySourceOwn
}

func (s *Service) logCopied(ctx context.Context, tutor domain.UserID, item slog.Attr, source string, target string, tasks int, blocks int, links int) {
	s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "bank.copied", tutorAttribute(tutor), item, slog.String("source", source),
		slog.String("target", target), slog.Int("task_count", tasks), slog.Int("block_count", blocks), slog.Int("links_created", links))
}

func titleFromBlocks(blocks []domain.TemplateBlock, fallback string) (string, domain.NormalisedText, error) {
	candidates := []string{}
	for _, block := range blocks {
		text := block.Prompt
		if text == nil {
			text = block.Text
		}
		if text == nil {
			continue
		}
		collapsed := strings.Join(strings.Fields(*text), " ")
		if collapsed == "" {
			continue
		}
		candidates = append(candidates, truncatedRunes(collapsed, domain.LibraryTitleMaxRunes))
		break
	}
	candidates = append(candidates, fallback)
	for _, candidate := range candidates {
		if normalised, _, valid := domain.LibraryTitleLimits.Check(candidate); valid {
			return candidate, normalised, nil
		}
	}
	return "", "", validationOf([]domain.FieldIssue{{Path: "body", Code: domain.FieldInvalid}})
}

func truncatedRunes(text string, limit int) string {
	if utf8.RuneCountInString(text) <= limit {
		return text
	}
	runes := []rune(text)
	return strings.TrimSpace(string(runes[:limit]))
}

func (s *Service) CopySharedTask(ctx context.Context, actor domain.TutorActor, id domain.SharedTaskID, request SharedCopy) (Task, error) {
	tutor := actor.UserID
	var created Task
	var copied copiedBlocks
	err := s.write(ctx, actor, func(repos repositories.Repositories, now time.Time) error {
		if err := s.deps.Library.RequireFolder(ctx, repos, tutor, request.Folder); err != nil {
			return err
		}
		shared, err := lockSharedSources(ctx, repos, []domain.SharedTaskID{id}, nil)
		if err != nil {
			return err
		}
		if request.Bookmark {
			existing, err := repos.Bank.Bookmarks(ctx, tutor, []domain.SharedTaskID{id})
			if err != nil {
				return err
			}
			if len(existing) > 0 {
				created, err = s.taskOf(ctx, repos, tutor, existing[0].ID, now)
				return err
			}
		}
		source := shared.content[id]
		blocks, err := storedBlocks(source.Blocks)
		if err != nil {
			return err
		}
		if err := s.copyShared(&copied, id, blocks); err != nil {
			return err
		}
		title, _, err := titleFromBlocks(copied.blocks, source.SourceName)
		if err != nil {
			return err
		}
		place := domain.BankPlace{
			Subject: source.SubjectID, Section: source.SectionID, Topic: source.TopicID, Exam: source.ExamID, Part: source.Part, Line: source.Line,
		}
		taskID, err := s.createCopiedTask(ctx, repos, tutor, title, request.Folder, place, copied, now)
		if err != nil {
			return err
		}
		if request.Bookmark {
			marked, err := repos.Bank.MarkBookmark(ctx, tutor, taskID, id)
			if err != nil {
				return err
			}
			if !marked {
				return library.ErrConflict
			}
		}
		created, err = s.taskOf(ctx, repos, tutor, taskID, now)
		if err != nil {
			return err
		}
		repos.AfterCommit(ctx, func(ctx context.Context) {
			s.logCopied(ctx, tutor, taskAttribute(taskID), domain.BankCopySourceShared, domain.BankCopyTargetBank, 1, len(copied.blocks),
				len(copied.links))
		})
		return nil
	})
	s.logQuota(ctx, tutor, err)
	return created, err
}

func (s *Service) createCopiedTask(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, title string, folder *domain.FolderID, place domain.BankPlace,
	copied copiedBlocks, now time.Time,
) (domain.BankTaskID, error) {
	prepared, err := prepare(title, copied.blocks)
	if err != nil {
		return domain.BankTaskID{}, err
	}
	if prepared.Content.BlocksBytes > domain.BankCopyMaxBlockBytes {
		return domain.BankTaskID{}, tooMany()
	}
	if err := s.deps.Library.RefuseBeyondBankTaskCaps(ctx, repos, tutor); err != nil {
		return domain.BankTaskID{}, err
	}
	if err := s.deps.Library.RefuseBeyondBudget(ctx, repos, tutor, nil, prepared.Content.BlocksBytes); err != nil {
		return domain.BankTaskID{}, err
	}
	added, err := s.copiedReferences(ctx, repos, tutor, copied, nil)
	if err != nil {
		return domain.BankTaskID{}, err
	}
	id, err := core.NewID[domain.BankTaskID](s.deps.Random)
	if err != nil {
		return domain.BankTaskID{}, err
	}
	if err := repos.Bank.CreateTask(ctx, repositories.NewBankTask{
		ID: id, Tutor: tutor, Folder: folder, Content: repositories.BankTaskContent{Template: prepared.Content, Place: place}, Now: now,
	}); err != nil {
		return domain.BankTaskID{}, err
	}
	links, err := newLinksOf(copied.links)
	if err != nil {
		return domain.BankTaskID{}, err
	}
	if err := repos.Bank.CreateLinks(ctx, taskLinkItem(id), tutor, links, now); err != nil {
		return domain.BankTaskID{}, err
	}
	if err := repos.Bank.AddTaskReferences(ctx, id, added, now); err != nil {
		return domain.BankTaskID{}, err
	}
	repos.AfterCommit(ctx, func(ctx context.Context) { s.logReferencesAdded(ctx, added) })
	return id, nil
}

func (s *Service) SaveBlockToBank(
	ctx context.Context, actor domain.TutorActor, template domain.TemplateID, block string, request BlockToBank,
) (Task, error) {
	tutor := actor.UserID
	var created Task
	var copied copiedBlocks
	err := s.write(ctx, actor, func(repos repositories.Repositories, now time.Time) error {
		row, err := repos.Library.LiveTemplate(ctx, tutor, template)
		if errors.Is(err, repositories.ErrNotFound) {
			return library.ErrNotFound
		}
		if err != nil {
			return err
		}
		blocks, err := storedBlocks(row.Blocks)
		if err != nil {
			return err
		}
		wanted, valid := domain.ParseUUID[domain.EntityID](block)
		index := slices.IndexFunc(blocks, func(candidate domain.TemplateBlock) bool {
			parsed, parsedValid := domain.ParseUUID[domain.EntityID](candidate.ID)
			return valid && parsedValid && parsed == wanted
		})
		if index < 0 {
			return library.ErrNotFound
		}
		if err := s.deps.Library.RequireFolder(ctx, repos, tutor, request.Folder); err != nil {
			return err
		}
		if err := s.refuseUnknownNodes(ctx, repos, request.Place, nil); err != nil {
			return err
		}
		links, err := repos.Bank.ItemLinks(ctx, library.TemplateLinkItem(template))
		if err != nil {
			return err
		}
		keys, err := repos.Bank.ItemCopyKeys(ctx, library.TemplateLinkItem(template))
		if err != nil {
			return err
		}
		source := ownSource{blocks: blocks[index : index+1], links: links, keys: keys}
		if held, found := linkOf(links, wanted); found && held.RemovedAt == nil {
			if err := refuseLegallyTakenDown(ctx, repos, []domain.SharedTaskID{held.SharedTask}); err != nil {
				return err
			}
		}
		if err := s.checkPlace(ctx, repos, request.Place, nil); err != nil {
			return err
		}
		if err := s.copyOwn(&copied, source); err != nil {
			return err
		}
		taskID, err := s.createCopiedTask(ctx, repos, tutor, request.Title, request.Folder, request.Place, copied, now)
		if err != nil {
			return err
		}
		created, err = s.taskOf(ctx, repos, tutor, taskID, now)
		if err != nil {
			return err
		}
		repos.AfterCommit(ctx, func(ctx context.Context) {
			s.logCopied(ctx, tutor, taskAttribute(taskID), domain.BankCopySourceOwn, domain.BankCopyTargetBank, 1, len(copied.blocks),
				len(copied.links))
		})
		return nil
	})
	s.logQuota(ctx, tutor, err)
	return created, err
}

func (s *Service) BankWarning(ctx context.Context, tutor domain.UserID, id domain.TemplateID) ([]string, error) {
	affected := []string{}
	err := s.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		row, err := repos.Library.LiveTemplate(ctx, tutor, id)
		if errors.Is(err, repositories.ErrNotFound) {
			return library.ErrNotFound
		}
		if err != nil {
			return err
		}
		blocks, err := storedBlocks(row.Blocks)
		if err != nil {
			return err
		}
		keys, err := repos.Bank.ItemCopyKeys(ctx, library.TemplateLinkItem(id))
		if err != nil {
			return err
		}
		for _, block := range blocks {
			parsed, valid := domain.ParseUUID[domain.EntityID](block.ID)
			index := slices.IndexFunc(keys, func(key repositories.BankItemKey) bool { return valid && key.Block == parsed })
			if index < 0 {
				continue
			}
			var stored domain.BankCopyKey
			if err := json.Unmarshal(keys[index].Key, &stored); err != nil {
				return fmt.Errorf("decode a stored bank copy key: %w", err)
			}
			earns, err := domain.BankKeyEarnsPoints(block, stored, keys[index].Fingerprint)
			if err != nil {
				return err
			}
			if earns {
				affected = append(affected, block.ID)
			}
		}
		return nil
	})
	return affected, err
}
