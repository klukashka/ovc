package repositories

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type (
	NewNotification          = dbgen.InsertNotificationParams
	Notification             = dbgen.ListRecentNotificationsRow
	NotificationRelationship = dbgen.ListNotificationRelationshipsRow
	NotificationJoinRequest  = dbgen.ListNotificationJoinRequestsRow
)

type Notifications struct {
	queries *dbgen.Queries
}

func (r Notifications) Insert(ctx context.Context, row NewNotification) (bool, error) {
	rows, err := r.queries.InsertNotification(ctx, row)
	return applied(rows, err, "insert notification")
}

type StudentNotification struct {
	ID             domain.NotificationID
	Student        domain.UserID
	Submission     domain.SubmissionID
	Relationship   domain.RelationshipID
	IdempotencyKey string
}

func (r Notifications) InsertStudents(
	ctx context.Context, tutor domain.UserID, event domain.NotificationEvent, students []StudentNotification, now time.Time,
) ([]domain.NotificationSignal, error) {
	if len(students) == 0 {
		return nil, nil
	}
	params := dbgen.InsertStudentNotificationsParams{
		TutorID: uuidOf(tutor), Event: string(event), CreatedAt: now,
		Ids:             make([]pgtype.UUID, len(students)),
		UserIds:         make([]pgtype.UUID, len(students)),
		SubjectIds:      make([]pgtype.UUID, len(students)),
		RelationshipIds: make([]pgtype.UUID, len(students)),
		IdempotencyKeys: make([]string, len(students)),
	}
	for i, student := range students {
		params.Ids[i] = uuidOf(student.ID)
		params.UserIds[i] = uuidOf(student.Student)
		params.SubjectIds[i] = uuidOf(student.Submission)
		params.RelationshipIds[i] = uuidOf(student.Relationship)
		params.IdempotencyKeys[i] = student.IdempotencyKey
	}
	rows, err := r.queries.InsertStudentNotifications(ctx, params)
	if err != nil {
		return nil, fmt.Errorf("insert student notifications: %w", err)
	}
	signals := make([]domain.NotificationSignal, 0, len(rows))
	for _, row := range rows {
		signals = append(signals, domain.NotificationSignal{User: row.UserID, Notification: row.ID})
	}
	return signals, nil
}

func (r Notifications) DeleteNaming(ctx context.Context, account domain.UserID) (int64, error) {
	rows, err := r.queries.DeleteNotificationsNaming(ctx, account)
	return counted(rows, err, "delete notifications naming an account")
}

func (r Notifications) DeleteBatchNaming(ctx context.Context, account domain.UserID, batch int32) (int64, error) {
	rows, err := r.queries.DeleteNotificationsNamingBatch(ctx, dbgen.DeleteNotificationsNamingBatchParams{AccountID: account, BatchSize: batch})
	return counted(rows, err, "delete a batch of notifications naming an account")
}

func (r Notifications) DeleteBefore(ctx context.Context, before time.Time, batch int32) (int64, error) {
	ids, err := r.queries.DeleteNotificationsBefore(ctx, dbgen.DeleteNotificationsBeforeParams{Before: before, BatchSize: batch})
	if err != nil {
		return 0, fmt.Errorf("delete old notifications: %w", err)
	}
	return int64(len(ids)), nil
}

func (r Notifications) Relationships(ctx context.Context, ids []domain.RelationshipID) ([]NotificationRelationship, error) {
	rows, err := r.queries.ListNotificationRelationships(ctx, uuids(ids))
	if err != nil {
		return nil, fmt.Errorf("list notification relationships: %w", err)
	}
	return rows, nil
}

func (r Notifications) JoinRequests(ctx context.Context, ids []domain.JoinRequestID) ([]NotificationJoinRequest, error) {
	rows, err := r.queries.ListNotificationJoinRequests(ctx, uuids(ids))
	if err != nil {
		return nil, fmt.Errorf("list notification join requests: %w", err)
	}
	return rows, nil
}

func (r Notifications) Recent(ctx context.Context, user domain.UserID, role domain.Role, now time.Time) ([]Notification, error) {
	events := domain.RecentUpdateEvents(role)
	kinds := make([]string, 0, len(events))
	for _, event := range events {
		kinds = append(kinds, string(event))
	}
	rows, err := r.queries.ListRecentNotifications(ctx, dbgen.ListRecentNotificationsParams{
		UserID: user, Kinds: kinds, After: now.Add(-domain.RecentUpdateWindow), RowLimit: domain.RecentUpdateLimit,
	})
	if err != nil {
		return nil, fmt.Errorf("list recent notifications: %w", err)
	}
	return rows, nil
}
