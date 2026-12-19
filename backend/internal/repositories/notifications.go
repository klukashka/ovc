package repositories

import (
	"context"
	"fmt"
	"time"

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

type StudentNotification struct {
	ID             domain.NotificationID
	Student        domain.UserID
	Subject        domain.EntityID
	Relationship   domain.RelationshipID
	IdempotencyKey string
}

type InsertedNotification = dbgen.InsertStudentNotificationsRow

func (r Notifications) InsertStudents(ctx context.Context, tutor domain.UserID, event domain.NotificationEvent, now time.Time, rows []StudentNotification) ([]InsertedNotification, error) {
	if len(rows) == 0 {
		return nil, nil
	}
	params := dbgen.InsertStudentNotificationsParams{Tutor: uuidOf(tutor), Kind: string(event), CreatedAt: now}
	for _, row := range rows {
		params.Ids = append(params.Ids, uuidOf(row.ID))
		params.Students = append(params.Students, uuidOf(row.Student))
		params.Subjects = append(params.Subjects, uuidOf(row.Subject))
		params.Relationships = append(params.Relationships, uuidOf(row.Relationship))
		params.IdempotencyKeys = append(params.IdempotencyKeys, row.IdempotencyKey)
	}
	inserted, err := r.queries.InsertStudentNotifications(ctx, params)
	return one(inserted, err, "insert student notifications")
}

func (r Notifications) Insert(ctx context.Context, row NewNotification) (bool, error) {
	rows, err := r.queries.InsertNotification(ctx, row)
	return applied(rows, err, "insert notification")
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
