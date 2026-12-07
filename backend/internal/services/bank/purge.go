package bank

import (
	"context"
	"log/slog"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/library"
)

type Purge struct {
	Random core.RandomSource
	Logger *slog.Logger
}

func (p Purge) TutorSteps() []library.PurgeStep {
	return []library.PurgeStep{basketBatch, linksBatch, p.taskReferencesBatch, tasksBatch}
}

func (p Purge) taskReferencesBatch(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, batch int32, now time.Time) (int64, error) {
	references, err := repos.Bank.TaskReferencesBatchOfTutor(ctx, tutor, batch)
	if err != nil || len(references) == 0 {
		return 0, err
	}
	if err := repos.TutorProfiles.Lock(ctx, tutor); err != nil {
		return 0, err
	}
	removed, err := repos.Bank.RemoveTaskReferencesOfTutor(ctx, tutor, references)
	if err != nil {
		return 0, err
	}
	if err := library.ReleaseReferences(ctx, repos, p.Random, p.Logger, domain.ReferenceBankTask, removed, now); err != nil {
		return 0, err
	}
	return int64(len(removed)), nil
}

func basketBatch(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, batch int32, _ time.Time) (int64, error) {
	if err := repos.TutorProfiles.Lock(ctx, tutor); err != nil {
		return 0, err
	}
	return repos.Bank.DeleteBasketBatchOfTutor(ctx, tutor, batch)
}

func linksBatch(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, batch int32, _ time.Time) (int64, error) {
	if err := repos.TutorProfiles.Lock(ctx, tutor); err != nil {
		return 0, err
	}
	return repos.Bank.DeleteLinksBatchOfTutor(ctx, tutor, batch)
}

func tasksBatch(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, batch int32, _ time.Time) (int64, error) {
	if err := repos.TutorProfiles.Lock(ctx, tutor); err != nil {
		return 0, err
	}
	return repos.Bank.DeleteTasksBatchOfTutor(ctx, tutor, batch)
}
