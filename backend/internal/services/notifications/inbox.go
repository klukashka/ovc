package notifications

import (
	"context"
	"log/slog"
	"time"

	"ovc/backend/internal/adapters/clock"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/accounts"
)

type InboxDependencies struct {
	Store  *repositories.Store
	Clock  clock.Source
	Logger *slog.Logger
}

type Inbox struct {
	deps InboxDependencies
}

func NewInbox(dependencies InboxDependencies) *Inbox {
	return &Inbox{deps: dependencies}
}

type Link struct {
	Kind domain.NotificationLinkKind
	ID   domain.EntityID
}

type Item struct {
	ID           domain.NotificationID
	Event        domain.NotificationEvent
	CreatedAt    time.Time
	Label        *string
	LabelDeleted bool
	LabelKind    *domain.LabelKind
	Colour       *domain.Colour
	Link         *Link
}

type subjects struct {
	relationships map[domain.RelationshipID]repositories.NotificationRelationship
	requests      map[domain.JoinRequestID]repositories.NotificationJoinRequest
	groups        map[domain.GroupID]repositories.NotificationGroup
	titles        map[domain.SubmissionID]string
}

func loadSubjects(
	ctx context.Context, repos repositories.Repositories, principal accounts.Principal, rows []repositories.Notification, now time.Time,
) (subjects, error) {
	var relationshipIDs []domain.RelationshipID
	var requestIDs []domain.JoinRequestID
	var groupIDs []domain.GroupID
	var submissionIDs []domain.SubmissionID
	for _, row := range rows {
		if row.Event == domain.NotificationIssueWithdrawn {
			submissionIDs = append(submissionIDs, domain.SubmissionID(row.SubjectID))
		}
		if row.RelationshipID != nil {
			relationshipIDs = append(relationshipIDs, *row.RelationshipID)
		}
		if row.Event == domain.NotificationJoinRequestDeclined {
			requestIDs = append(requestIDs, domain.JoinRequestID(row.SubjectID))
		}
		if row.Event == domain.NotificationGroupArchived {
			groupIDs = append(groupIDs, domain.GroupID(row.SubjectID))
		}
	}
	loaded := subjects{
		relationships: map[domain.RelationshipID]repositories.NotificationRelationship{},
		requests:      map[domain.JoinRequestID]repositories.NotificationJoinRequest{},
		groups:        map[domain.GroupID]repositories.NotificationGroup{},
		titles:        map[domain.SubmissionID]string{},
	}
	if err := loaded.loadSubmissions(ctx, repos, principal, submissionIDs, now); err != nil {
		return subjects{}, err
	}
	if principal.Role == domain.RoleStudent && len(groupIDs) > 0 {
		groups, err := repos.Notifications.Groups(ctx, principal.UserID, groupIDs)
		if err != nil {
			return subjects{}, err
		}
		for _, group := range groups {
			loaded.groups[group.ID] = group
		}
	}
	if len(relationshipIDs) > 0 {
		relationships, err := repos.Notifications.Relationships(ctx, relationshipIDs)
		if err != nil {
			return subjects{}, err
		}
		for _, relationship := range relationships {
			tutor := domain.TutorStanding{State: relationship.TutorState, DeletedAt: relationship.TutorDeletedAt}
			if principal.Role == domain.RoleStudent && !tutor.ReadableAt(now) {
				continue
			}
			loaded.relationships[relationship.ID] = relationship
		}
	}
	if len(requestIDs) > 0 {
		requests, err := repos.Notifications.JoinRequests(ctx, requestIDs)
		if err != nil {
			return subjects{}, err
		}
		for _, request := range requests {
			loaded.requests[request.ID] = request
		}
	}
	return loaded, nil
}

func (s subjects) loadSubmissions(
	ctx context.Context, repos repositories.Repositories, principal accounts.Principal, ids []domain.SubmissionID, now time.Time,
) error {
	if len(ids) == 0 {
		return nil
	}
	rows, err := repos.Homework.ReadableSubmissionTitles(ctx, principal.UserID, ids, now)
	if err != nil {
		return err
	}
	for _, row := range rows {
		s.titles[row.ID] = row.Title
	}
	return nil
}

func (s subjects) item(principal accounts.Principal, row repositories.Notification) Item {
	item := Item{ID: row.ID, Event: row.Event, CreatedAt: row.CreatedAt}
	switch row.Event {
	case domain.NotificationLowBalance, domain.NotificationPaymentMarked:
		if principal.Role == domain.RoleTutor {
			s.tutorCard(principal.UserID, row, &item)
		}
	case domain.NotificationInvitationAccepted, domain.NotificationRelationshipEnded:
		if principal.Role == domain.RoleTutor {
			s.tutorCard(principal.UserID, row, &item)
		} else {
			s.studentRelationship(principal.UserID, row, &item)
		}
	case domain.NotificationJoinRequestAccepted:
		s.studentRelationship(principal.UserID, row, &item)
	case domain.NotificationJoinRequestDeclined:
		if request, found := s.requests[domain.JoinRequestID(row.SubjectID)]; found && request.StudentID == principal.UserID {
			item.Link = &Link{Kind: domain.LinkMyTutors, ID: domain.EntityID(request.ID)}
		}
	case domain.NotificationGroupArchived:
		s.archivedGroupRow(principal, row, &item)
	case domain.NotificationIssueWithdrawn:
		s.assignmentRow(principal, row, &item)
	case domain.NotificationExportReady, domain.NotificationExportFailed:
		item.Link = &Link{Kind: domain.LinkMyData, ID: row.SubjectID}
	}
	return item
}

func (s subjects) assignmentRow(principal accounts.Principal, row repositories.Notification, item *Item) {
	if principal.Role != domain.RoleStudent {
		return
	}
	if title, readable := s.titles[domain.SubmissionID(row.SubjectID)]; readable {
		item.Label = &title
		item.Link = &Link{Kind: domain.LinkAssignment, ID: row.SubjectID}
	}
	s.studentColour(principal.UserID, row, item)
}

func (s subjects) archivedGroupRow(principal accounts.Principal, row repositories.Notification, item *Item) {
	group, found := s.groups[domain.GroupID(row.SubjectID)]
	if principal.Role != domain.RoleStudent || !found || row.TutorID == nil || group.TutorID != *row.TutorID {
		return
	}
	if group.Member {
		name := group.Name
		item.Label = &name
	} else {
		kind := domain.LabelGroup
		item.LabelKind = &kind
	}
	s.studentColour(principal.UserID, row, item)
}

func (s subjects) studentColour(student domain.UserID, row repositories.Notification, item *Item) {
	if row.RelationshipID == nil {
		return
	}
	if link, found := s.relationships[*row.RelationshipID]; found && link.StudentID != nil && *link.StudentID == student && listedInMyTutors(link.State) {
		item.Colour = link.Colour
	}
}

func (s subjects) tutorCard(tutor domain.UserID, row repositories.Notification, item *Item) {
	if row.RelationshipID == nil {
		return
	}
	card, found := s.relationships[*row.RelationshipID]
	if !found || card.TutorID != tutor {
		return
	}
	if card.DisplayName == nil {
		kind := domain.ErasedCardLabel(card.DiscardReason)
		item.LabelKind = &kind
	} else {
		item.Label = card.DisplayName
	}
	if card.State != domain.RelationshipDiscarded {
		item.Link = &Link{Kind: domain.LinkStudentCard, ID: domain.EntityID(card.ID)}
	}
}

func (s subjects) studentRelationship(student domain.UserID, row repositories.Notification, item *Item) {
	if row.RelationshipID == nil {
		return
	}
	link, found := s.relationships[*row.RelationshipID]
	if !found || link.StudentID == nil || *link.StudentID != student || !listedInMyTutors(link.State) {
		return
	}
	name := link.TutorName
	item.Label = &name
	item.Colour = link.Colour
	item.Link = &Link{Kind: domain.LinkMyTutors, ID: domain.EntityID(link.ID)}
}

func listedInMyTutors(state domain.RelationshipState) bool {
	switch state {
	case domain.RelationshipActive, domain.RelationshipProvisional, domain.RelationshipEnded:
		return true
	case domain.RelationshipInvited, domain.RelationshipReclaimPending, domain.RelationshipDiscarded:
		return false
	}
	return false
}

func (i *Inbox) Cleanup(ctx context.Context, now time.Time) (int64, error) {
	var deleted int64
	for range cleanupBatches {
		removed, err := i.deps.Store.Repositories().Notifications.DeleteBefore(ctx, now.Add(-domain.NotificationRetention), cleanupBatchRows)
		if err != nil {
			return deleted, err
		}
		deleted += removed
		if removed < cleanupBatchRows {
			break
		}
	}
	return deleted, nil
}

const (
	cleanupBatches   = 10
	cleanupBatchRows = 1000
)

func (i *Inbox) RecentUpdates(ctx context.Context, principal accounts.Principal) ([]Item, error) {
	now, err := i.deps.Clock.Instant(ctx)
	if err != nil {
		return nil, err
	}
	items := []Item{}
	err = i.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		rows, err := repos.Notifications.Recent(ctx, principal.UserID, principal.Role, now)
		if err != nil {
			return err
		}
		loaded, err := loadSubjects(ctx, repos, principal, rows, now)
		if err != nil {
			return err
		}
		for _, row := range rows {
			items = append(items, loaded.item(principal, row))
		}
		return nil
	})
	return items, err
}
