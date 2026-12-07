package bank

import (
	"context"
	"errors"
	"log/slog"
	"slices"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/library"
)

type BasketTask struct {
	Shared *SharedTask
	Own    *Task
}

type BasketEntry struct {
	ID   domain.BankBasketEntryID
	Task BasketTask
}

type Basket struct {
	Entries []BasketEntry
	Dropped int
}

type BasketAddition struct {
	Bank domain.BankKind
	Task domain.EntityID
}

func (s *Service) Basket(ctx context.Context, actor domain.TutorActor) (Basket, error) {
	var basket Basket
	err := s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		now, err := s.deps.Library.LockConfirmedTutor(ctx, repos, actor)
		if err != nil {
			return err
		}
		dropped, err := repos.Bank.DeleteDroppedBasketEntries(ctx, actor.UserID)
		if err != nil {
			return err
		}
		basket, err = s.basketOf(ctx, repos, actor.UserID, now)
		basket.Dropped = len(dropped)
		return err
	})
	return basket, err
}

func (s *Service) basketOf(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, now time.Time) (Basket, error) {
	rows, err := repos.Bank.BasketEntries(ctx, tutor)
	if err != nil {
		return Basket{}, err
	}
	entries, err := s.entriesOf(ctx, repos, tutor, rows, now)
	return Basket{Entries: entries}, err
}

func (s *Service) entriesOf(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, rows []repositories.BankBasketEntry, now time.Time,
) ([]BasketEntry, error) {
	var sharedIDs []domain.SharedTaskID
	var ownIDs []domain.BankTaskID
	for _, row := range rows {
		if row.SharedTaskID != nil {
			sharedIDs = append(sharedIDs, *row.SharedTaskID)
		}
		if row.BankTaskID != nil {
			ownIDs = append(ownIDs, *row.BankTaskID)
		}
	}
	shared, err := s.sharedOfBasket(ctx, repos, tutor, sharedIDs, now)
	if err != nil {
		return nil, err
	}
	own, err := s.ownOfBasket(ctx, repos, tutor, ownIDs, now)
	if err != nil {
		return nil, err
	}
	entries := make([]BasketEntry, 0, len(rows))
	for _, row := range rows {
		entry := BasketEntry{ID: row.ID}
		switch {
		case row.SharedTaskID != nil:
			task, found := shared[*row.SharedTaskID]
			if !found {
				continue
			}
			entry.Task.Shared = &task
		case row.BankTaskID != nil:
			task, found := own[*row.BankTaskID]
			if !found {
				continue
			}
			entry.Task.Own = &task
		}
		entries = append(entries, entry)
	}
	return entries, nil
}

func (s *Service) sharedOfBasket(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, ids []domain.SharedTaskID, now time.Time,
) (map[domain.SharedTaskID]SharedTask, error) {
	found := map[domain.SharedTaskID]SharedTask{}
	if len(ids) == 0 {
		return found, nil
	}
	rows, err := repos.Bank.ListedSharedTasksByID(ctx, ids)
	if err != nil {
		return nil, err
	}
	shared := make([]sharedRow, 0, len(rows))
	for _, row := range rows {
		shared = append(shared, sharedRow{
			id: row.ID, sourceName: row.SourceName, blocks: row.Blocks,
			place: domain.BankPlace{Subject: row.SubjectID, Section: row.SectionID, Topic: row.TopicID, Exam: row.ExamID, Part: row.Part, Line: row.Line},
		})
	}
	tasks, err := s.sharedTasksOf(ctx, repos, tutor, shared, now)
	if err != nil {
		return nil, err
	}
	for _, task := range tasks {
		found[task.ID] = task
	}
	return found, nil
}

func (s *Service) ownOfBasket(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, ids []domain.BankTaskID, now time.Time,
) (map[domain.BankTaskID]Task, error) {
	found := map[domain.BankTaskID]Task{}
	if len(ids) == 0 {
		return found, nil
	}
	rows, err := repos.Bank.LiveTasksByID(ctx, tutor, ids)
	if err != nil {
		return nil, err
	}
	tasks, err := s.ownTasksOf(ctx, repos, tutor, rows, now)
	if err != nil {
		return nil, err
	}
	for _, task := range tasks {
		found[task.ID] = task
	}
	return found, nil
}

func (s *Service) AddToBasket(ctx context.Context, actor domain.TutorActor, addition BasketAddition) (BasketEntry, bool, error) {
	tutor := actor.UserID
	var entry BasketEntry
	var created bool
	err := s.write(ctx, actor, func(repos repositories.Repositories, now time.Time) error {
		var shared *domain.SharedTaskID
		var own *domain.BankTaskID
		switch addition.Bank {
		case domain.BankShared:
			id := domain.SharedTaskID(addition.Task)
			if err := requireListed(ctx, repos, id); err != nil {
				return err
			}
			shared = &id
		case domain.BankOwn:
			id := domain.BankTaskID(addition.Task)
			if _, err := repos.Bank.LiveTask(ctx, tutor, id); err != nil {
				if errors.Is(err, repositories.ErrNotFound) {
					return library.ErrNotFound
				}
				return err
			}
			own = &id
		default:
			return library.ErrNotFound
		}
		existing, err := repos.Bank.BasketEntryOfTask(ctx, tutor, shared, own)
		if err == nil {
			entry, err = s.singleEntry(ctx, repos, tutor, existing, now)
			return err
		}
		if !errors.Is(err, repositories.ErrNotFound) {
			return err
		}
		counts, err := repos.Bank.CountBasketEntries(ctx, tutor)
		if err != nil {
			return err
		}
		if counts.Entries >= domain.BankBasketMaxEntries {
			return tooMany()
		}
		id, err := core.NewID[domain.BankBasketEntryID](s.deps.Random)
		if err != nil {
			return err
		}
		row := repositories.NewBankBasketEntry{ID: id, Tutor: tutor, Position: counts.LastPosition + 1, SharedTask: shared, BankTask: own, Now: now}
		if err := repos.Bank.CreateBasketEntry(ctx, row); err != nil {
			return err
		}
		entry, err = s.singleEntry(ctx, repos, tutor, repositories.BankBasketEntry{ID: id, Position: row.Position, SharedTaskID: shared, BankTaskID: own}, now)
		if err != nil {
			return err
		}
		created = true
		repos.AfterCommit(ctx, func(ctx context.Context) {
			s.logBasketChanged(ctx, tutor, domain.BankBasketAdd, int(counts.Entries)+1)
		})
		return nil
	})
	return entry, created, err
}

func requireListed(ctx context.Context, repos repositories.Repositories, id domain.SharedTaskID) error {
	states, err := repos.Bank.LockSharedTaskStates(ctx, []domain.SharedTaskID{id})
	if err != nil {
		return err
	}
	if len(states) != 1 || states[0].State != domain.SharedTaskListed {
		return library.ErrNotFound
	}
	return nil
}

func (s *Service) singleEntry(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, row repositories.BankBasketEntry, now time.Time,
) (BasketEntry, error) {
	entries, err := s.entriesOf(ctx, repos, tutor, []repositories.BankBasketEntry{row}, now)
	if err != nil {
		return BasketEntry{}, err
	}
	if len(entries) != 1 {
		return BasketEntry{}, library.ErrNotFound
	}
	return entries[0], nil
}

func (s *Service) ReorderBasket(ctx context.Context, actor domain.TutorActor, order []domain.BankBasketEntryID) (Basket, error) {
	tutor := actor.UserID
	if duplicated(order) {
		return Basket{}, validationOf([]domain.FieldIssue{{Path: "body.entry_ids", Code: domain.FieldInvalid}})
	}
	var basket Basket
	err := s.write(ctx, actor, func(repos repositories.Repositories, now time.Time) error {
		dropped, err := repos.Bank.DeleteDroppedBasketEntries(ctx, tutor)
		if err != nil {
			return err
		}
		rows, err := repos.Bank.BasketEntries(ctx, tutor)
		if err != nil {
			return err
		}
		wanted := withoutDropped(order, dropped)
		if !sameEntries(rows, wanted) {
			return library.ErrConflict
		}
		if _, err := repos.Bank.ReorderBasket(ctx, tutor, wanted); err != nil {
			return err
		}
		basket, err = s.basketOf(ctx, repos, tutor, now)
		if err != nil {
			return err
		}
		basket.Dropped = len(dropped)
		repos.AfterCommit(ctx, func(ctx context.Context) {
			s.logBasketChanged(ctx, tutor, domain.BankBasketReorder, len(wanted))
		})
		return nil
	})
	return basket, err
}

func duplicated(order []domain.BankBasketEntryID) bool {
	seen := map[domain.BankBasketEntryID]bool{}
	for _, id := range order {
		if seen[id] {
			return true
		}
		seen[id] = true
	}
	return false
}

func withoutDropped(order []domain.BankBasketEntryID, dropped []domain.BankBasketEntryID) []domain.BankBasketEntryID {
	kept := make([]domain.BankBasketEntryID, 0, len(order))
	for _, id := range order {
		if !slices.Contains(dropped, id) {
			kept = append(kept, id)
		}
	}
	return kept
}

func sameEntries(rows []repositories.BankBasketEntry, wanted []domain.BankBasketEntryID) bool {
	if len(rows) != len(wanted) {
		return false
	}
	for _, row := range rows {
		if !slices.Contains(wanted, row.ID) {
			return false
		}
	}
	return true
}

func (s *Service) RemoveFromBasket(ctx context.Context, actor domain.TutorActor, id domain.BankBasketEntryID) error {
	tutor := actor.UserID
	return s.write(ctx, actor, func(repos repositories.Repositories, _ time.Time) error {
		removed, err := repos.Bank.DeleteBasketEntry(ctx, tutor, id)
		if err != nil || removed == 0 {
			return err
		}
		counts, err := repos.Bank.CountBasketEntries(ctx, tutor)
		if err != nil {
			return err
		}
		repos.AfterCommit(ctx, func(ctx context.Context) {
			s.logBasketChanged(ctx, tutor, domain.BankBasketRemove, int(counts.Entries))
		})
		return nil
	})
}

func (s *Service) ClearBasket(ctx context.Context, actor domain.TutorActor) error {
	tutor := actor.UserID
	return s.write(ctx, actor, func(repos repositories.Repositories, _ time.Time) error {
		if _, err := repos.Bank.ClearBasket(ctx, tutor); err != nil {
			return err
		}
		repos.AfterCommit(ctx, func(ctx context.Context) {
			s.logBasketChanged(ctx, tutor, domain.BankBasketClear, 0)
		})
		return nil
	})
}

func (s *Service) logBasketChanged(ctx context.Context, tutor domain.UserID, change domain.BankBasketChange, entries int) {
	s.deps.Logger.LogAttrs(ctx, slog.LevelDebug, "bank.basket.changed", tutorAttribute(tutor), slog.String("change", string(change)),
		slog.Int("entry_count", entries))
}

type ExportBasketEntry struct {
	Position   int32
	Bank       domain.BankKind
	Task       domain.EntityID
	Title      *string
	Subject    *Node
	Section    *Node
	Topic      *Node
	SourceName *string
}

func (s *Service) BasketExportIn(ctx context.Context, repos repositories.Repositories, tutor domain.UserID) ([]ExportBasketEntry, error) {
	rows, err := repos.Bank.ExportableBasket(ctx, tutor)
	if err != nil {
		return nil, err
	}
	var sharedIDs []domain.SharedTaskID
	for _, row := range rows {
		if row.SharedTaskID != nil {
			sharedIDs = append(sharedIDs, *row.SharedTaskID)
		}
	}
	places := map[domain.SharedTaskID]domain.BankPlace{}
	if len(sharedIDs) > 0 {
		shared, err := repos.Bank.ListedSharedTasksByID(ctx, sharedIDs)
		if err != nil {
			return nil, err
		}
		for _, task := range shared {
			places[task.ID] = domain.BankPlace{Subject: task.SubjectID, Section: task.SectionID, Topic: task.TopicID}
		}
	}
	language, err := languageOf(ctx, repos, tutor)
	if err != nil {
		return nil, err
	}
	entries := make([]ExportBasketEntry, 0, len(rows))
	for _, row := range rows {
		if row.BankTaskID != nil {
			entries = append(entries, ExportBasketEntry{Position: row.Position, Bank: domain.BankOwn, Task: domain.EntityID(*row.BankTaskID), Title: row.OwnTitle})
			continue
		}
		if row.SharedTaskID == nil {
			continue
		}
		place, found := places[*row.SharedTaskID]
		if !found {
			continue
		}
		names, err := s.namesOf(ctx, repos, place, language)
		if err != nil {
			return nil, err
		}
		entries = append(entries, ExportBasketEntry{
			Position: row.Position, Bank: domain.BankShared, Task: domain.EntityID(*row.SharedTaskID), Subject: &names.subject, Section: &names.section,
			Topic: &names.topic, SourceName: row.SharedSourceName,
		})
	}
	return entries, nil
}
