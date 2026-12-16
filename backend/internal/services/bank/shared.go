package bank

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/library"
)

type sharedRow struct {
	id         domain.SharedTaskID
	sourceName string
	place      domain.BankPlace
	blocks     []byte
}

func storedBlocks(blocks []byte) ([]domain.TemplateBlock, error) {
	var stored []domain.TemplateBlock
	if err := json.Unmarshal(blocks, &stored); err != nil {
		return nil, fmt.Errorf("decode stored bank task blocks: %w", err)
	}
	return stored, nil
}

func (s *Service) sharedAddress(task domain.SharedTaskID) library.FileAddress {
	return func(attachment domain.AttachmentID, disposition domain.Disposition, now time.Time) (string, time.Time) {
		return s.deps.Addresses.SharedTaskAddress(attachment, task, disposition, now)
	}
}

func (s *Service) SharedTask(ctx context.Context, viewer domain.UserID, id domain.SharedTaskID) (SharedTask, error) {
	now, err := s.deps.Clock.Instant(ctx)
	if err != nil {
		return SharedTask{}, err
	}
	var task SharedTask
	err = s.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		row, err := listedSharedTask(ctx, repos, id)
		if err != nil {
			return err
		}
		tasks, err := s.sharedTasksOf(ctx, repos, viewer, []sharedRow{row}, now)
		if err != nil {
			return err
		}
		task = tasks[0]
		return nil
	})
	return task, err
}

func listedSharedTask(ctx context.Context, repos repositories.Repositories, id domain.SharedTaskID) (sharedRow, error) {
	row, err := repos.Bank.ListedSharedTask(ctx, id)
	if errors.Is(err, repositories.ErrNotFound) {
		return sharedRow{}, library.ErrNotFound
	}
	if err != nil {
		return sharedRow{}, err
	}
	return sharedRow{
		id: row.ID, sourceName: row.SourceName, blocks: row.Blocks,
		place: domain.BankPlace{Subject: row.SubjectID, Section: row.SectionID, Topic: row.TopicID, Exam: row.ExamID, Part: row.Part, Line: row.Line},
	}, nil
}

func (s *Service) sharedTasksOf(
	ctx context.Context, repos repositories.Repositories, viewer domain.UserID, rows []sharedRow, now time.Time,
) ([]SharedTask, error) {
	language, err := languageOf(ctx, repos, viewer)
	if err != nil {
		return nil, err
	}
	ids := make([]domain.SharedTaskID, 0, len(rows))
	places := make([]domain.BankPlace, 0, len(rows))
	for _, row := range rows {
		ids = append(ids, row.id)
		places = append(places, row.place)
	}
	named, err := loadNodeNames(ctx, repos, places, language)
	if err != nil {
		return nil, err
	}
	bookmarks, err := repos.Bank.Bookmarks(ctx, viewer, ids)
	if err != nil {
		return nil, err
	}
	bySource := make(map[domain.SharedTaskID]*Bookmark, len(bookmarks))
	for _, item := range bookmarks {
		if item.BookmarkSource != nil {
			bySource[*item.BookmarkSource] = &Bookmark{ID: item.ID, Version: item.Version}
		}
	}
	tasks := make([]SharedTask, 0, len(rows))
	for _, row := range rows {
		stored, err := storedBlocks(row.blocks)
		if err != nil {
			return nil, err
		}
		blocks, err := s.deps.Library.DescribeBlocks(ctx, repos, viewer, stored, s.sharedAddress(row.id), now)
		if err != nil {
			return nil, err
		}
		names, err := named.forPlace(row.place)
		if err != nil {
			return nil, err
		}
		tasks = append(tasks, SharedTask{
			Bookmark: bySource[row.id], ID: row.id, SourceName: row.sourceName, Subject: names.subject, Section: names.section, Topic: names.topic, Exam: names.exam,
			Part: row.place.Part, Line: row.place.Line, Blocks: library.StudentBlocks(blocks),
		})
	}
	return tasks, nil
}

func (s *Service) ownTasksOf(
	ctx context.Context, repos repositories.Repositories, viewer domain.UserID, rows []repositories.OwnSearchRow, now time.Time,
) ([]Task, error) {
	language, err := languageOf(ctx, repos, viewer)
	if err != nil {
		return nil, err
	}
	ids := make([]domain.EntityID, 0, len(rows))
	places := make([]domain.BankPlace, 0, len(rows))
	for _, row := range rows {
		ids = append(ids, domain.EntityID(row.ID))
		places = append(places, domain.BankPlace{Subject: row.SubjectID, Section: row.SectionID, Topic: row.TopicID, Exam: row.ExamID, Part: row.Part, Line: row.Line})
	}
	named, err := loadNodeNames(ctx, repos, places, language)
	if err != nil {
		return nil, err
	}
	sources, err := repos.Bank.LinkSourcesOfItems(ctx, domain.BankLinkBankTask, ids)
	if err != nil {
		return nil, err
	}
	tasks := make([]Task, 0, len(rows))
	for i, row := range rows {
		stored, err := storedBlocks(row.Blocks)
		if err != nil {
			return nil, err
		}
		blocks, err := s.deps.Library.DescribeBlocks(ctx, repos, viewer, stored, s.taskAddress(row.ID), now)
		if err != nil {
			return nil, err
		}
		blocks = library.AnnotateLinks(blocks, sources[domain.EntityID(row.ID)])
		names, err := named.forPlace(places[i])
		if err != nil {
			return nil, err
		}
		tasks = append(tasks, Task{
			ID: row.ID, Title: row.Title, Folder: row.FolderID, Subject: names.subject, Section: names.section, Topic: names.topic, Exam: names.exam,
			Part: row.Part, Line: row.Line, Blocks: blocks, SourceNames: sourceNamesOf(blocks), Version: row.Version, Ready: row.Ready,
			Problems:      domain.TemplateProblems(stored),
			QuestionCount: row.QuestionCount, MaxPoints: row.MaxPoints, CreatedAt: row.CreatedAt, UpdatedAt: row.UpdatedAt,
		})
	}
	return tasks, nil
}
