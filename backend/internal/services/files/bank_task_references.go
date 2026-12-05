package files

import (
	"context"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

type bankTaskAuthorization struct{}

func (bankTaskAuthorization) kind() domain.ReferenceKind {
	return domain.ReferenceBankTask
}

func (bankTaskAuthorization) visible(
	ctx context.Context, repos repositories.Repositories, viewer domain.UserID, attachment domain.AttachmentID, _ time.Time,
) ([]visibleReference, error) {
	tasks, err := repos.Bank.VisibleTasks(ctx, viewer, attachment)
	if err != nil {
		return nil, err
	}
	visible := make([]visibleReference, 0, len(tasks))
	for _, task := range tasks {
		visible = append(visible, visibleReference{
			reference: DownloadReference{Kind: domain.ReferenceBankTask, Item: domain.EntityID(task.ID)}, width: task.Width,
		})
	}
	return visible, nil
}

func (bankTaskAuthorization) servable(
	ctx context.Context, repos repositories.Repositories, attachment domain.AttachmentID, item domain.EntityID, _ time.Time,
) (repositories.ServableFile, error) {
	return repos.Bank.ServableTaskFile(ctx, attachment, item)
}

func (s *Service) BankTaskAddress(id domain.AttachmentID, task domain.BankTaskID, disposition domain.Disposition, now time.Time) (string, time.Time) {
	address, err := s.ReferenceAddress(id, DownloadReference{Kind: domain.ReferenceBankTask, Item: domain.EntityID(task)}, disposition, now)
	if err != nil {
		panic("a bank task download token could not be minted")
	}
	return address.URL, address.ExpiresAt
}
