package bankimport

import (
	"bytes"
	"context"
	"errors"
	"slices"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/library"
)

const takedownTutorPage = 1000

var errUnknownLinkKind = errors.New("a bank source link names an unknown item kind")

type ExportWithdrawer interface {
	Apply(ctx context.Context, repos repositories.Repositories, now time.Time) error
}

type TakedownResult struct {
	Committed bool
	Counts    domain.BankTakedownCounts
}

type takedownItem struct {
	item   repositories.BankLinkItem
	blocks []domain.EntityID
}

type takedownBatch struct {
	replaced      []repositories.BankLinkItem
	basketEntries int64
	touched       bool
}

type takedownTally struct {
	replaced      map[repositories.BankLinkItem]bool
	basketEntries int64
	invalidated   map[domain.UserID]bool
}

func (t takedownTally) counts() domain.BankTakedownCounts {
	counts := domain.BankTakedownCounts{BasketEntries: t.basketEntries, Exports: int64(len(t.invalidated))}
	for item := range t.replaced {
		if item.Kind == domain.BankLinkTemplate {
			counts.Templates++
		} else {
			counts.BankTasks++
		}
	}
	return counts
}

type replacedContent struct {
	prepared library.PreparedContent
	changed  bool
}

var errTakedownMissedItem = errors.New("a locked live item took no takedown update")

func (s *Service) TakeDown(ctx context.Context, key string, kind domain.SharedTaskTakedownKind) (TakedownResult, error) {
	var result TakedownResult
	if !domain.ValidBankSourceKey(key) {
		return result, ErrUnknownSourceKey
	}
	var task domain.SharedTaskID
	err := s.write(ctx, func(repos repositories.Repositories, now time.Time) error {
		row, err := repos.BankImport.LockTaskForTakedown(ctx, key)
		if errors.Is(err, repositories.ErrNotFound) {
			return ErrUnknownSourceKey
		}
		if err != nil {
			return err
		}
		if row.State == domain.SharedTaskTakenDown && kind == domain.SharedTaskTakedownOrdinary {
			return ErrWrongState
		}
		task = row.ID
		if row.TakenDownKind != nil && *row.TakenDownKind == domain.SharedTaskTakedownLegal {
			return nil
		}
		return repos.BankImport.TakeDownTask(ctx, row.ID, kind, now)
	})
	if err != nil {
		return result, err
	}
	result.Committed = true
	if kind == domain.SharedTaskTakedownOrdinary {
		return result, nil
	}
	result.Counts, err = s.removeCopies(ctx, task)
	if err != nil {
		return result, err
	}
	return result, s.write(ctx, func(repos repositories.Repositories, now time.Time) error {
		row, err := repos.BankImport.LockTaskForTakedown(ctx, key)
		if err != nil {
			return err
		}
		if row.State != domain.SharedTaskTakenDown || row.TakenDownKind == nil || *row.TakenDownKind != domain.SharedTaskTakedownLegal {
			return ErrWrongState
		}
		return repos.BankImport.Tombstone(ctx, key, now)
	})
}

func (s *Service) Restore(ctx context.Context, key string) error {
	if !domain.ValidBankSourceKey(key) {
		return ErrUnknownSourceKey
	}
	return s.write(ctx, func(repos repositories.Repositories, now time.Time) error {
		row, err := repos.BankImport.LockTaskForTakedown(ctx, key)
		if errors.Is(err, repositories.ErrNotFound) {
			return ErrUnknownSourceKey
		}
		if err != nil {
			return err
		}
		if row.State != domain.SharedTaskTakenDown {
			return ErrWrongState
		}
		if err := repos.BankImport.RestoreTask(ctx, row.ID, now); err != nil {
			return err
		}
		_, err = repos.BankImport.LiftTombstone(ctx, key, now)
		return err
	})
}

func (s *Service) removeCopies(ctx context.Context, task domain.SharedTaskID) (domain.BankTakedownCounts, error) {
	tally := takedownTally{replaced: map[repositories.BankLinkItem]bool{}, invalidated: map[domain.UserID]bool{}}
	for {
		found, err := s.takedownPass(ctx, task, &tally)
		if err != nil {
			return tally.counts(), err
		}
		if !found {
			return tally.counts(), nil
		}
	}
}

func (s *Service) takedownPass(ctx context.Context, task domain.SharedTaskID, tally *takedownTally) (bool, error) {
	found := false
	var after domain.UserID
	for {
		var tutors []domain.UserID
		err := s.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
			var err error
			tutors, err = repos.BankImport.TakedownTutors(ctx, task, after, takedownTutorPage)
			return err
		})
		if err != nil {
			return found, err
		}
		for _, tutor := range tutors {
			batch, err := s.takedownBatch(ctx, task, tutor)
			if err != nil {
				return found, err
			}
			found = found || batch.touched
			tally.basketEntries += batch.basketEntries
			for _, item := range batch.replaced {
				tally.replaced[item] = true
			}
			if batch.touched {
				tally.invalidated[tutor] = true
			}
		}
		if len(tutors) < takedownTutorPage {
			return found, nil
		}
		after = tutors[len(tutors)-1]
	}
}

func (s *Service) takedownBatch(ctx context.Context, task domain.SharedTaskID, tutor domain.UserID) (takedownBatch, error) {
	var batch takedownBatch
	err := s.write(ctx, func(repos repositories.Repositories, now time.Time) error {
		batch = takedownBatch{}
		language, err := repos.BankImport.LockTakedownTutor(ctx, tutor)
		if errors.Is(err, repositories.ErrNotFound) {
			return nil
		}
		if err != nil {
			return err
		}
		err = repos.TutorProfiles.Lock(ctx, tutor)
		if errors.Is(err, repositories.ErrNotFound) {
			return nil
		}
		if err != nil {
			return err
		}
		links, err := repos.BankImport.TakedownLinks(ctx, task, tutor, domain.BankTakedownBatch)
		if err != nil {
			return err
		}
		for _, item := range itemsOf(links) {
			replaced, err := s.takeDownItem(ctx, repos, tutor, item, language, now)
			if err != nil {
				return err
			}
			if replaced {
				batch.replaced = append(batch.replaced, item.item)
			}
		}
		deleted, err := repos.BankImport.DeleteTakedownLinks(ctx, task, tutor, links)
		if err != nil {
			return err
		}
		if batch.basketEntries, err = repos.BankImport.DeleteTakedownBasketEntries(ctx, task, tutor); err != nil {
			return err
		}
		batch.touched = deleted > 0 || batch.basketEntries > 0
		if !batch.touched {
			return nil
		}
		if err := repos.InvalidateExports(domain.ExportCauseBankLegalTakedown, tutor); err != nil {
			return err
		}
		return s.deps.Exports.Apply(ctx, repos, now)
	})
	return batch, err
}

func itemsOf(links []repositories.BankTakedownLink) []takedownItem {
	var items []takedownItem
	for _, link := range links {
		index := slices.IndexFunc(items, func(item takedownItem) bool { return item.item == link.Item })
		if index < 0 {
			items = append(items, takedownItem{item: link.Item})
			index = len(items) - 1
		}
		items[index].blocks = append(items[index].blocks, link.Block)
	}
	slices.SortFunc(items, func(left takedownItem, right takedownItem) int {
		if order := bytes.Compare(left.item.ID[:], right.item.ID[:]); order != 0 {
			return order
		}
		return bytes.Compare([]byte(left.item.Kind), []byte(right.item.Kind))
	})
	return items
}

func (s *Service) takeDownItem(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, item takedownItem, language domain.Language, now time.Time,
) (bool, error) {
	switch item.item.Kind {
	case domain.BankLinkTemplate:
		return s.takeDownTemplate(ctx, repos, tutor, domain.TemplateID(item.item.ID), item.blocks, language, now)
	case domain.BankLinkBankTask:
		return s.takeDownOwnTask(ctx, repos, tutor, domain.BankTaskID(item.item.ID), item.blocks, language, now)
	}
	return false, errUnknownLinkKind
}

func (s *Service) takeDownTemplate(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, id domain.TemplateID, linked []domain.EntityID, language domain.Language,
	now time.Time,
) (bool, error) {
	state, err := repos.Library.LockTemplate(ctx, tutor, id)
	if errors.Is(err, repositories.ErrNotFound) || (err == nil && state.DeletedAt != nil) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	row, err := repos.Library.LiveTemplate(ctx, tutor, id)
	if err != nil {
		return false, err
	}
	replaced, err := replaceLinked(row.Title, row.Blocks, linked, language)
	if err != nil {
		return false, err
	}
	applied, err := repos.BankImport.TakeDownTemplateBlocks(ctx, tutor, id, replaced.prepared.Content, now)
	if err != nil {
		return false, err
	}
	if !applied {
		return false, errTakedownMissedItem
	}
	if !replaced.changed {
		return false, nil
	}
	existing, err := repos.Library.TemplateReferences(ctx, id)
	if err != nil {
		return false, err
	}
	unused, err := unusedReferences(ctx, repos, tutor, existing, replaced.prepared.Checked)
	if err != nil {
		return false, err
	}
	removed, err := repos.Library.RemoveTemplateReferences(ctx, id, unused)
	if err != nil {
		return false, err
	}
	return true, library.ReleaseReferences(ctx, repos, s.deps.Random, s.deps.Logger, domain.ReferenceTemplate, removed, now)
}

func (s *Service) takeDownOwnTask(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, id domain.BankTaskID, linked []domain.EntityID, language domain.Language,
	now time.Time,
) (bool, error) {
	state, err := repos.Bank.LockTask(ctx, tutor, id)
	if errors.Is(err, repositories.ErrNotFound) || (err == nil && state.DeletedAt != nil) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	row, err := repos.Bank.LiveTask(ctx, tutor, id)
	if err != nil {
		return false, err
	}
	replaced, err := replaceLinked(row.Title, row.Blocks, linked, language)
	if err != nil {
		return false, err
	}
	applied, err := repos.BankImport.TakeDownBankTaskBlocks(ctx, tutor, id, replaced.prepared.Content, now)
	if err != nil {
		return false, err
	}
	if !applied {
		return false, errTakedownMissedItem
	}
	if !replaced.changed {
		return false, nil
	}
	existing, err := repos.Bank.TaskReferences(ctx, id)
	if err != nil {
		return false, err
	}
	unused, err := unusedReferences(ctx, repos, tutor, existing, replaced.prepared.Checked)
	if err != nil {
		return false, err
	}
	removed, err := repos.Bank.RemoveTaskReferences(ctx, id, unused)
	if err != nil {
		return false, err
	}
	return true, library.ReleaseReferences(ctx, repos, s.deps.Random, s.deps.Logger, domain.ReferenceBankTask, removed, now)
}

func replaceLinked(title string, stored []byte, linked []domain.EntityID, language domain.Language) (replacedContent, error) {
	blocks, err := library.StoredBlocks(stored)
	if err != nil {
		return replacedContent{}, err
	}
	changed := false
	for index, block := range blocks {
		id, valid := domain.ParseUUID[domain.EntityID](block.ID)
		if valid && slices.Contains(linked, id) {
			blocks[index] = domain.BankTakedownNoticeBlock(block.ID, language)
			changed = true
		}
	}
	prepared, err := library.PrepareContent(title, blocks)
	if err != nil {
		return replacedContent{}, err
	}
	return replacedContent{prepared: prepared, changed: changed}, nil
}

func unusedReferences(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, existing []domain.AttachmentID, checked domain.CheckedTemplate,
) ([]domain.AttachmentID, error) {
	kept := slices.Clone(checked.Resources)
	for _, block := range checked.Images {
		kept = append(kept, block.Images...)
	}
	materials := make([]domain.MaterialID, 0, len(checked.Materials))
	for _, block := range checked.Materials {
		materials = append(materials, block.Material)
	}
	rows, err := repos.Library.TemplateBlockMaterials(ctx, tutor, materials)
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		kept = append(kept, row.AttachmentID)
	}
	var unused []domain.AttachmentID
	for _, attachment := range existing {
		if !slices.Contains(kept, attachment) {
			unused = append(unused, attachment)
		}
	}
	return unused, nil
}
