package bank

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/library"
)

type Task struct {
	ID            domain.BankTaskID
	Title         string
	Folder        *domain.FolderID
	Subject       Node
	Section       Node
	Topic         Node
	Exam          *Node
	Part          *int32
	Line          *int32
	Blocks        []library.TemplateBlock
	SourceNames   []string
	Version       int64
	Ready         bool
	Problems      []domain.TemplateProblem
	QuestionCount int32
	MaxPoints     int32
	CreatedAt     time.Time
	UpdatedAt     time.Time
}

type NewTask struct {
	Title     string
	Folder    *domain.FolderID
	Place     domain.BankPlace
	Blocks    []domain.TemplateBlock
	LinkFrom  []domain.BankLinkFrom
	CreateKey *string
}

type TaskSave struct {
	Title    string
	Folder   *domain.FolderID
	Place    domain.BankPlace
	Blocks   []domain.TemplateBlock
	LinkFrom []domain.BankLinkFrom
	Version  int64
	SaveID   domain.TemplateSaveID
}

type TaskMove struct {
	Folder  *domain.FolderID
	Version int64
}

type TaskCopy struct {
	Title  string
	Folder *domain.FolderID
}

func prepare(title string, blocks []domain.TemplateBlock) (library.PreparedContent, error) {
	if issues := domain.CheckBankBlockCount(len(blocks)); len(issues) > 0 {
		return library.PreparedContent{}, validationOf(issues)
	}
	return library.PrepareContent(title, blocks)
}

func (s *Service) CreateTask(ctx context.Context, actor domain.TutorActor, request NewTask) (Task, error) {
	tutor := actor.UserID
	if request.CreateKey != nil {
		replayed, found, err := s.replayCreate(ctx, s.deps.Store.Repositories(), tutor, *request.CreateKey)
		if err != nil || found {
			return replayed, err
		}
	}
	var created Task
	err := s.write(ctx, actor, func(repos repositories.Repositories, now time.Time) error {
		if request.CreateKey != nil {
			replayed, found, err := s.replayCreate(ctx, repos, tutor, *request.CreateKey)
			if err != nil || found {
				created = replayed
				return err
			}
		}
		if err := s.deps.Library.RequireFolder(ctx, repos, tutor, request.Folder); err != nil {
			return err
		}
		if err := s.refuseUnknownNodes(ctx, repos, request.Place, nil); err != nil {
			return err
		}
		prepared, err := prepare(request.Title, request.Blocks)
		if err != nil {
			return err
		}
		if err := library.RefuseLinkFrom(request.Blocks, request.LinkFrom); err != nil {
			return err
		}
		if err := s.checkPlace(ctx, repos, request.Place, nil); err != nil {
			return err
		}
		plan, err := s.deps.Library.PlanReferences(ctx, repos, tutor, nil, prepared.Checked, now)
		if err != nil {
			return err
		}
		if err := s.deps.Library.RefuseBeyondBankTaskCaps(ctx, repos, tutor); err != nil {
			return err
		}
		if err := s.deps.Library.RefuseBeyondBudget(ctx, repos, tutor, nil, prepared.Content.BlocksBytes); err != nil {
			return err
		}
		id, err := core.NewID[domain.BankTaskID](s.deps.Random)
		if err != nil {
			return err
		}
		if err := repos.Bank.CreateTask(ctx, repositories.NewBankTask{
			ID: id, Tutor: tutor, Folder: request.Folder, CreateKey: request.CreateKey,
			Content: repositories.BankTaskContent{Template: prepared.Content, Place: request.Place}, Now: now,
		}); err != nil {
			return err
		}
		if err := s.applyReferences(ctx, repos, tutor, id, plan, now); err != nil {
			return err
		}
		created, err = s.taskOf(ctx, repos, tutor, id, now)
		if err != nil {
			return err
		}
		repos.AfterCommit(ctx, func(ctx context.Context) {
			s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "bank.task.created", tutorAttribute(tutor), taskAttribute(id),
				slog.Int("block_count", len(prepared.Checked.Blocks)))
		})
		return nil
	})
	s.logQuota(ctx, tutor, err)
	return created, err
}

func (s *Service) replayCreate(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, key string) (Task, bool, error) {
	existing, err := repos.Bank.TaskByCreateKey(ctx, tutor, key)
	if errors.Is(err, repositories.ErrNotFound) {
		return Task{}, false, nil
	}
	if err != nil {
		return Task{}, false, err
	}
	if existing.DeletedAt != nil {
		return Task{}, true, library.ErrNotFound
	}
	now, err := s.deps.Clock.Instant(ctx)
	if err != nil {
		return Task{}, false, err
	}
	task, err := s.taskOf(ctx, repos, tutor, existing.ID, now)
	return task, true, err
}

func (s *Service) Task(ctx context.Context, tutor domain.UserID, id domain.BankTaskID) (Task, error) {
	now, err := s.deps.Clock.Instant(ctx)
	if err != nil {
		return Task{}, err
	}
	var task Task
	err = s.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		task, err = s.taskOf(ctx, repos, tutor, id, now)
		return err
	})
	return task, err
}

func (s *Service) SaveTask(ctx context.Context, actor domain.TutorActor, id domain.BankTaskID, save TaskSave) (Task, error) {
	tutor := actor.UserID
	err := s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		now, err := s.deps.Library.LockConfirmedTutor(ctx, repos, actor)
		if err != nil {
			return err
		}
		last, err := repos.Bank.TaskLastSave(ctx, tutor, id)
		if err == nil && last != nil && *last == save.SaveID {
			return nil
		}
		if err != nil && !errors.Is(err, repositories.ErrNotFound) {
			return err
		}
		return s.limited(ctx, tutor, s.deps.Library.ReserveSaveSlot(ctx, repos, tutor, id.String(), now))
	})
	if err != nil {
		return Task{}, err
	}
	var saved Task
	err = s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
		now, err := s.deps.Library.LockConfirmedTutor(ctx, repos, actor)
		if err != nil {
			return err
		}
		state, err := repos.Bank.LockTask(ctx, tutor, id)
		if errors.Is(err, repositories.ErrNotFound) || (err == nil && state.DeletedAt != nil) {
			return library.ErrNotFound
		}
		if err != nil {
			return err
		}
		if state.LastSaveID != nil && *state.LastSaveID == save.SaveID {
			saved, err = s.taskOf(ctx, repos, tutor, id, now)
			return err
		}
		if err := s.deps.Library.RequireFolder(ctx, repos, tutor, save.Folder); err != nil {
			return err
		}
		kept := placeOfState(state)
		if err := s.refuseUnknownNodes(ctx, repos, save.Place, &kept); err != nil {
			return err
		}
		if state.Version != save.Version {
			s.deps.Logger.LogAttrs(ctx, slog.LevelDebug, "bank.save_conflict", tutorAttribute(tutor), taskAttribute(id))
			return library.ErrConflict
		}
		prepared, err := prepare(save.Title, save.Blocks)
		if err != nil {
			return err
		}
		if err := s.checkPlace(ctx, repos, save.Place, &kept); err != nil {
			return err
		}
		previous, err := previousTaskBlocks(ctx, repos, tutor, id, save.LinkFrom)
		if err != nil {
			return err
		}
		if err := s.links.ReconcileLinks(ctx, repos, library.LinkedSave{
			Tutor: tutor, Item: taskLinkItem(id), Previous: previous, Saved: prepared.Checked.Blocks, From: save.LinkFrom, Now: now,
		}); err != nil {
			return err
		}
		existing, err := repos.Bank.TaskReferences(ctx, id)
		if err != nil {
			return err
		}
		plan, err := s.deps.Library.PlanReferences(ctx, repos, tutor, existing, prepared.Checked, now)
		if err != nil {
			return err
		}
		if err := s.deps.Library.RefuseBeyondBudget(ctx, repos, tutor, &id, prepared.Content.BlocksBytes); err != nil {
			return err
		}
		if _, err := repos.Bank.SaveTask(ctx, repositories.BankTaskSave{
			ID: id, Tutor: tutor, Folder: save.Folder, SaveID: save.SaveID, Content: repositories.BankTaskContent{Template: prepared.Content, Place: save.Place}, Now: now,
		}); err != nil {
			return err
		}
		if err := s.applyReferences(ctx, repos, tutor, id, plan, now); err != nil {
			return err
		}
		saved, err = s.taskOf(ctx, repos, tutor, id, now)
		if err != nil {
			return err
		}
		repos.AfterCommit(ctx, func(ctx context.Context) {
			s.deps.Logger.LogAttrs(ctx, slog.LevelDebug, "bank.task.saved", tutorAttribute(tutor), taskAttribute(id),
				slog.Int("block_count", len(prepared.Checked.Blocks)), slog.Int("references_added", len(plan.Added)),
				slog.Int("references_removed", len(plan.Removed)))
		})
		return nil
	})
	s.logQuota(ctx, tutor, err)
	return saved, err
}

func (s *Service) refuseUnknownNodes(ctx context.Context, repos repositories.Repositories, place domain.BankPlace, kept *domain.BankPlace) error {
	rows, err := repos.Bank.NodesByID(ctx, place.Nodes())
	if err != nil {
		return err
	}
	if !lookupOf(rows).Known(place, kept) {
		return library.ErrNotFound
	}
	return nil
}

func placeOfState(state repositories.BankTaskState) domain.BankPlace {
	return domain.BankPlace{
		Subject: state.SubjectID, Section: state.SectionID, Topic: state.TopicID, Exam: state.ExamID, Part: state.Part, Line: state.Line,
	}
}

func (s *Service) MoveTask(ctx context.Context, actor domain.TutorActor, id domain.BankTaskID, move TaskMove) (Task, error) {
	tutor := actor.UserID
	var moved Task
	err := s.write(ctx, actor, func(repos repositories.Repositories, now time.Time) error {
		state, err := repos.Bank.LockTask(ctx, tutor, id)
		if errors.Is(err, repositories.ErrNotFound) || (err == nil && state.DeletedAt != nil) {
			return library.ErrNotFound
		}
		if err != nil {
			return err
		}
		if err := s.deps.Library.RequireFolder(ctx, repos, tutor, move.Folder); err != nil {
			return err
		}
		if state.Version != move.Version {
			return library.ErrConflict
		}
		if !sameFolder(move.Folder, state.FolderID) {
			if _, err := repos.Bank.MoveTask(ctx, tutor, id, move.Folder, now); err != nil {
				return err
			}
		}
		moved, err = s.taskOf(ctx, repos, tutor, id, now)
		return err
	})
	return moved, err
}

func sameFolder(left *domain.FolderID, right *domain.FolderID) bool {
	if left == nil || right == nil {
		return left == nil && right == nil
	}
	return *left == *right
}

func (s *Service) DuplicateTask(ctx context.Context, actor domain.TutorActor, id domain.BankTaskID, copyRequest TaskCopy) (Task, error) {
	tutor := actor.UserID
	var duplicate Task
	err := s.write(ctx, actor, func(repos repositories.Repositories, now time.Time) error {
		source, err := repos.Bank.LiveTask(ctx, tutor, id)
		if errors.Is(err, repositories.ErrNotFound) {
			return library.ErrNotFound
		}
		if err != nil {
			return err
		}
		if err := s.deps.Library.RequireFolder(ctx, repos, tutor, copyRequest.Folder); err != nil {
			return err
		}
		if err := s.links.RefuseHeldTakedowns(ctx, repos, taskLinkItem(id)); err != nil {
			return err
		}
		normalised, code, valid := domain.LibraryTitleLimits.Check(copyRequest.Title)
		if !valid {
			return validationOf([]domain.FieldIssue{{Path: "body.title", Code: code}})
		}
		if err := s.deps.Library.RefuseBeyondBankTaskCaps(ctx, repos, tutor); err != nil {
			return err
		}
		if err := s.deps.Library.RefuseBeyondBudget(ctx, repos, tutor, nil, source.BlocksBytes); err != nil {
			return err
		}
		references, err := repos.Bank.TaskReferences(ctx, id)
		if err != nil {
			return err
		}
		copyID, err := core.NewID[domain.BankTaskID](s.deps.Random)
		if err != nil {
			return err
		}
		content := repositories.TemplateContent{
			Title: copyRequest.Title, NormalisedTitle: normalised, Blocks: source.Blocks, BlocksBytes: source.BlocksBytes,
			Summary: domain.TemplateSummary{QuestionCount: source.QuestionCount, MaxPoints: source.MaxPoints, Ready: source.Ready},
		}
		place := domain.BankPlace{
			Subject: source.SubjectID, Section: source.SectionID, Topic: source.TopicID, Exam: source.ExamID, Part: source.Part, Line: source.Line,
		}
		if err := repos.Bank.CreateTask(ctx, repositories.NewBankTask{
			ID: copyID, Tutor: tutor, Folder: copyRequest.Folder, Content: repositories.BankTaskContent{Template: content, Place: place}, Now: now,
		}); err != nil {
			return err
		}
		if err := repos.Bank.AddTaskReferences(ctx, copyID, references, now); err != nil {
			return err
		}
		if err := s.links.DuplicateLinks(ctx, repos, taskLinkItem(id), taskLinkItem(copyID), now); err != nil {
			return err
		}
		links, err := repos.Bank.ItemLinks(ctx, taskLinkItem(copyID))
		if err != nil {
			return err
		}
		duplicate, err = s.taskOf(ctx, repos, tutor, copyID, now)
		if err != nil {
			return err
		}
		repos.AfterCommit(ctx, func(ctx context.Context) {
			s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "bank.copied", tutorAttribute(tutor), taskAttribute(copyID),
				slog.String("source", domain.BankCopySourceOwn), slog.String("target", domain.BankCopyTargetBank), slog.Int("task_count", 1),
				slog.Int("block_count", len(duplicate.Blocks)), slog.Int("links_created", liveLinkCount(links)))
			s.logReferencesAdded(ctx, references)
		})
		return nil
	})
	return duplicate, err
}

type BookmarkRemoval struct {
	Source  domain.SharedTaskID
	Version int64
}

func (s *Service) DeleteTask(ctx context.Context, actor domain.TutorActor, id domain.BankTaskID, bookmark *BookmarkRemoval) error {
	tutor := actor.UserID
	return s.write(ctx, actor, func(repos repositories.Repositories, now time.Time) error {
		state, err := repos.Bank.LockTask(ctx, tutor, id)
		if errors.Is(err, repositories.ErrNotFound) {
			return library.ErrNotFound
		}
		if err != nil {
			return err
		}
		if state.DeletedAt != nil {
			return nil
		}
		if bookmark != nil {
			if state.BookmarkSource == nil || *state.BookmarkSource != bookmark.Source {
				return library.ErrNotFound
			}
			states, err := repos.Bank.LockSharedTaskStates(ctx, []domain.SharedTaskID{bookmark.Source})
			if err != nil {
				return err
			}
			if len(states) != 1 || states[0].State != domain.SharedTaskListed {
				return library.ErrNotFound
			}
			if state.Version != bookmark.Version {
				return library.ErrConflict
			}
		}
		if _, err := repos.Bank.SoftDeleteTask(ctx, tutor, id, now); err != nil {
			return err
		}
		if err := s.links.RemoveLinks(ctx, repos, taskLinkItem(id), now); err != nil {
			return err
		}
		removed, err := repos.Bank.RemoveAllTaskReferences(ctx, id)
		if err != nil {
			return err
		}
		repos.AfterCommit(ctx, func(ctx context.Context) {
			s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "bank.task.deleted", tutorAttribute(tutor), taskAttribute(id))
		})
		return library.ReleaseReferences(ctx, repos, s.deps.Random, s.deps.Logger, domain.ReferenceBankTask, removed, now)
	})
}

func (s *Service) applyReferences(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, task domain.BankTaskID, plan library.ReferencePlan, now time.Time,
) error {
	removed, err := repos.Bank.RemoveTaskReferences(ctx, task, plan.Removed)
	if err != nil {
		return err
	}
	if err := library.ReleaseReferences(ctx, repos, s.deps.Random, s.deps.Logger, domain.ReferenceBankTask, removed, now); err != nil {
		return err
	}
	if err := repos.Library.BindUploads(ctx, plan.Pending, now); err != nil {
		return err
	}
	if err := repos.Bank.AddTaskReferences(ctx, task, plan.Added, now); err != nil {
		return err
	}
	charged, err := repos.Library.ChargeAll(ctx, tutor, plan.Pending, now)
	if err != nil {
		return err
	}
	if !charged {
		return library.ErrQuotaExceeded
	}
	repos.AfterCommit(ctx, func(ctx context.Context) { s.logReferencesAdded(ctx, plan.Added) })
	return nil
}

func (s *Service) logReferencesAdded(ctx context.Context, attachments []domain.AttachmentID) {
	for _, attachment := range attachments {
		s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "file.reference.added", attachmentAttribute(attachment),
			slog.String("ref_kind", string(domain.ReferenceBankTask)))
	}
}

func (s *Service) taskAddress(task domain.BankTaskID) library.FileAddress {
	return func(attachment domain.AttachmentID, disposition domain.Disposition, now time.Time) (string, time.Time) {
		return s.deps.Addresses.BankTaskAddress(attachment, task, disposition, now)
	}
}

func noAddress(domain.AttachmentID, domain.Disposition, time.Time) (string, time.Time) {
	return "", time.Time{}
}

func (s *Service) TaskPageIn(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, after domain.BankTaskID, limit int32, now time.Time,
) ([]Task, error) {
	ids, err := repos.Bank.ExportableTaskIDs(ctx, tutor, after, limit)
	if err != nil {
		return nil, err
	}
	tasks := make([]Task, 0, len(ids))
	for _, id := range ids {
		task, err := s.taskIn(ctx, repos, tutor, id, noAddress, now)
		if err != nil {
			return nil, err
		}
		tasks = append(tasks, task)
	}
	return tasks, nil
}

func (s *Service) taskOf(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, id domain.BankTaskID, now time.Time) (Task, error) {
	return s.taskIn(ctx, repos, tutor, id, s.taskAddress(id), now)
}

func (s *Service) taskIn(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, id domain.BankTaskID, address library.FileAddress, now time.Time,
) (Task, error) {
	row, err := repos.Bank.LiveTask(ctx, tutor, id)
	if errors.Is(err, repositories.ErrNotFound) {
		return Task{}, library.ErrNotFound
	}
	if err != nil {
		return Task{}, err
	}
	var stored []domain.TemplateBlock
	if err := json.Unmarshal(row.Blocks, &stored); err != nil {
		return Task{}, fmt.Errorf("decode stored bank task blocks: %w", err)
	}
	blocks, err := s.deps.Library.DescribeBlocks(ctx, repos, tutor, stored, address, now)
	if err != nil {
		return Task{}, err
	}
	sources, err := s.links.LinkSources(ctx, repos, taskLinkItem(id))
	if err != nil {
		return Task{}, err
	}
	blocks = library.AnnotateLinks(blocks, sources)
	language, err := languageOf(ctx, repos, tutor)
	if err != nil {
		return Task{}, err
	}
	place := domain.BankPlace{Subject: row.SubjectID, Section: row.SectionID, Topic: row.TopicID, Exam: row.ExamID, Part: row.Part, Line: row.Line}
	names, err := s.namesOf(ctx, repos, place, language)
	if err != nil {
		return Task{}, err
	}
	return Task{
		ID: row.ID, Title: row.Title, Folder: row.FolderID, Subject: names.subject, Section: names.section, Topic: names.topic, Exam: names.exam,
		Part: row.Part, Line: row.Line, Blocks: blocks, SourceNames: sourceNamesOf(blocks), Version: row.Version, Ready: row.Ready,
		Problems: domain.TemplateProblems(stored), QuestionCount: row.QuestionCount, MaxPoints: row.MaxPoints, CreatedAt: row.CreatedAt,
		UpdatedAt: row.UpdatedAt,
	}, nil
}

func sourceNamesOf(blocks []library.TemplateBlock) []string {
	names := []string{}
	for _, block := range blocks {
		if block.SourceName != nil && !slices.Contains(names, *block.SourceName) {
			names = append(names, *block.SourceName)
		}
	}
	return names
}

func previousTaskBlocks(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, id domain.BankTaskID, from []domain.BankLinkFrom,
) ([]domain.TemplateBlock, error) {
	if len(from) == 0 {
		return nil, nil
	}
	row, err := repos.Bank.LiveTask(ctx, tutor, id)
	if err != nil {
		return nil, err
	}
	return library.StoredBlocks(row.Blocks)
}
