package bank

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/library"
)

type SourceLinks struct{}

func blockIDsOf(blocks []domain.TemplateBlock) []domain.EntityID {
	ids := make([]domain.EntityID, 0, len(blocks))
	for _, block := range blocks {
		if id, valid := domain.ParseUUID[domain.EntityID](block.ID); valid {
			ids = append(ids, id)
		}
	}
	return ids
}

func linkOf(links []repositories.BankItemLink, block domain.EntityID) (repositories.BankItemLink, bool) {
	index := slices.IndexFunc(links, func(link repositories.BankItemLink) bool { return link.Block == block })
	if index < 0 {
		return repositories.BankItemLink{}, false
	}
	return links[index], true
}

func (SourceLinks) ReconcileLinks(ctx context.Context, repos repositories.Repositories, save library.LinkedSave) error {
	links, err := repos.Bank.ItemLinks(ctx, save.Item)
	if err != nil {
		return err
	}
	saved := blockIDsOf(save.Saved)
	windowStart := save.Now.Add(-domain.BankLinkWindow)
	if len(links) == 0 && len(save.From) == 0 {
		return nil
	}
	copies, tasks, problems := linkFromCopies(links, blockIDsOf(save.Previous), save, windowStart)
	if err := refuseLegallyTakenDown(ctx, repos, tasks); err != nil {
		return err
	}
	if len(problems) > 0 {
		return &library.ValidationError{Fields: problems}
	}
	if _, err := repos.Bank.MarkLinksRemoved(ctx, save.Item, saved, save.Now); err != nil {
		return err
	}
	if _, err := repos.Bank.RestoreLinks(ctx, save.Item, saved, windowStart); err != nil {
		return err
	}
	copied, err := repos.Bank.CopyLinksWithinItem(ctx, save.Item, copies, save.Now)
	if err != nil {
		return err
	}
	if copied != int64(len(copies)) {
		return library.ErrConflict
	}
	return copyKeysWithinItem(ctx, repos, save, copies)
}

func copyKeysWithinItem(ctx context.Context, repos repositories.Repositories, save library.LinkedSave, copies []repositories.BankLinkCopy) error {
	from := make([]domain.EntityID, 0, len(copies))
	for _, copied := range copies {
		from = append(from, copied.From)
	}
	stored, err := repos.Bank.BlockCopyKeys(ctx, save.Item, from)
	if err != nil {
		return err
	}
	created := make([]repositories.NewBankCopyKey, 0, len(copies))
	for _, copied := range copies {
		index := slices.IndexFunc(stored, func(key repositories.BankBlockKey) bool { return key.Block == copied.From })
		if index < 0 {
			continue
		}
		var key domain.BankCopyKey
		if err := json.Unmarshal(stored[index].Key, &key); err != nil {
			return fmt.Errorf("decode a stored bank copy key: %w", err)
		}
		remapped := key.Remapped(optionPositions(blockWithID(save.Saved, save.Previous, copied.From), blockWithID(nil, save.Saved, copied.Block)))
		canonical, err := remapped.Canonical()
		if err != nil {
			return err
		}
		fingerprint, err := remapped.Fingerprint()
		if err != nil {
			return err
		}
		created = append(created, repositories.NewBankCopyKey{Block: copied.Block, Key: canonical, Fingerprint: fingerprint})
	}
	return repos.Bank.CreateCopyKeys(ctx, save.Item, created)
}

func blockWithID(first []domain.TemplateBlock, then []domain.TemplateBlock, id domain.EntityID) *domain.TemplateBlock {
	for _, blocks := range [][]domain.TemplateBlock{first, then} {
		for index := range blocks {
			if parsed, valid := domain.ParseUUID[domain.EntityID](blocks[index].ID); valid && parsed == id {
				return &blocks[index]
			}
		}
	}
	return nil
}

func optionPositions(from *domain.TemplateBlock, to *domain.TemplateBlock) map[string]string {
	positions := map[string]string{}
	if from == nil || to == nil || from.Options == nil || to.Options == nil {
		return positions
	}
	for index, option := range *from.Options {
		if index < len(*to.Options) {
			positions[option.ID] = (*to.Options)[index].ID
		}
	}
	return positions
}

func linkFromCopies(
	links []repositories.BankItemLink, previous []domain.EntityID, save library.LinkedSave, windowStart time.Time,
) ([]repositories.BankLinkCopy, []domain.SharedTaskID, []library.FieldProblem) {
	var copies []repositories.BankLinkCopy
	var tasks []domain.SharedTaskID
	var problems []library.FieldProblem
	for _, request := range save.From {
		block, blockValid := domain.ParseUUID[domain.EntityID](request.Block)
		from, fromValid := domain.ParseUUID[domain.EntityID](request.From)
		_, alreadyLinked := linkOf(links, block)
		source, sourceFound := linkOf(links, from)
		allowed := blockValid && fromValid && block != from && !alreadyLinked && !slices.Contains(previous, block) && sourceFound &&
			(source.RemovedAt == nil || !source.RemovedAt.Before(windowStart))
		if !allowed {
			problems = append(problems, library.FieldProblem{Path: library.LinkFromPath(save.Saved, request.Block), Code: domain.FieldInvalid})
			continue
		}
		copies = append(copies, repositories.BankLinkCopy{Block: block, From: from})
		tasks = append(tasks, source.SharedTask)
	}
	return copies, tasks, problems
}

func refuseLegallyTakenDown(ctx context.Context, repos repositories.Repositories, tasks []domain.SharedTaskID) error {
	distinct := slices.Clone(tasks)
	slices.SortFunc(distinct, func(left domain.SharedTaskID, right domain.SharedTaskID) int { return bytes.Compare(left[:], right[:]) })
	distinct = slices.Compact(distinct)
	states, err := repos.Bank.LockSharedTaskStates(ctx, distinct)
	if err != nil {
		return err
	}
	for _, state := range states {
		if state.TakenDownKind != nil && *state.TakenDownKind == domain.SharedTaskTakedownLegal {
			return library.ErrConflict
		}
	}
	return nil
}

func liveLinkCount(links []repositories.BankItemLink) int {
	count := 0
	for _, link := range links {
		if link.RemovedAt == nil {
			count++
		}
	}
	return count
}

func linkedTasks(links []repositories.BankItemLink) []domain.SharedTaskID {
	tasks := make([]domain.SharedTaskID, 0, len(links))
	for _, link := range links {
		tasks = append(tasks, link.SharedTask)
	}
	return tasks
}

func (SourceLinks) RefuseHeldTakedowns(ctx context.Context, repos repositories.Repositories, item repositories.BankLinkItem) error {
	links, err := repos.Bank.ItemLinks(ctx, item)
	if err != nil {
		return err
	}
	return refuseLegallyTakenDown(ctx, repos, linkedTasks(links))
}

func (SourceLinks) DuplicateLinks(
	ctx context.Context, repos repositories.Repositories, source repositories.BankLinkItem, target repositories.BankLinkItem, now time.Time,
) error {
	return repos.Bank.DuplicateLinks(ctx, source, target, now)
}

func (SourceLinks) RemoveLinks(ctx context.Context, repos repositories.Repositories, item repositories.BankLinkItem, now time.Time) error {
	_, err := repos.Bank.MarkLinksRemoved(ctx, item, nil, now)
	return err
}

func (SourceLinks) LinkSources(ctx context.Context, repos repositories.Repositories, item repositories.BankLinkItem) (map[string]repositories.BankLinkSource, error) {
	rows, err := repos.Bank.LinkSources(ctx, item)
	if err != nil {
		return nil, err
	}
	sources := make(map[string]repositories.BankLinkSource, len(rows))
	for _, row := range rows {
		sources[row.Block.String()] = row
	}
	return sources, nil
}

func taskLinkItem(task domain.BankTaskID) repositories.BankLinkItem {
	return repositories.BankLinkItem{Kind: domain.BankLinkBankTask, ID: domain.EntityID(task)}
}
