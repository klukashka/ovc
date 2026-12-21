package tutoring

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/accounts"
	"ovc/backend/internal/services/bank"
	"ovc/backend/internal/services/chat"
	"ovc/backend/internal/services/finance"
	"ovc/backend/internal/services/homework"
	"ovc/backend/internal/services/library"
)

const DefaultPurgeBatchRows int32 = 500

var errDeletionTransition = errors.New("a relationship cannot take the transition of an account's deletion")

type tutorDeletion struct {
	tutor        domain.UserID
	ended        []ending
	removed      []repositories.Relationship
	discarded    int
	revoked      int64
	expired      int64
	archived     []domain.GroupID
	lessons      []lessonEffects
	emailsQueued int64
}

func (s *Service) OnAccountDeleted(
	ctx context.Context, repos repositories.Repositories, user domain.UserID, role domain.Role, now time.Time,
) (accounts.Announce, error) {
	if role == domain.RoleTutor {
		deletion, err := s.applyTutorDeletion(ctx, repos, user, now)
		if err != nil {
			return nil, err
		}
		return func(ctx context.Context) { s.announceTutorDeletion(ctx, deletion) }, nil
	}
	return s.applyStudentDeletion(ctx, repos, user, now)
}

func (s *Service) applyTutorDeletion(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, now time.Time) (tutorDeletion, error) {
	deletion := tutorDeletion{tutor: tutor}
	if err := repos.TutorProfiles.Lock(ctx, tutor); err != nil {
		return tutorDeletion{}, err
	}
	if err := repos.Relationships.LockOfTutor(ctx, tutor); err != nil {
		return tutorDeletion{}, err
	}
	if err := nameExportAudience(ctx, repos, tutor, domain.ExportCauseTutorDeleted); err != nil {
		return tutorDeletion{}, err
	}
	audience, err := s.audienceOfTutor(ctx, repos, tutor)
	if err != nil {
		return tutorDeletion{}, err
	}
	discarded, err := repos.Relationships.DiscardForTutorDeletion(ctx, tutor, now)
	if err != nil {
		return tutorDeletion{}, err
	}
	var discardedLinks []repositories.LinkStudent
	for _, card := range discarded {
		transition, allowed := domain.NextRelationshipState(card.PreviousState, domain.CauseTutorDeleted)
		if !allowed || transition.To != domain.RelationshipDiscarded || transition.NewCard {
			return tutorDeletion{}, fmt.Errorf("discard relationship %s: %w", card.ID, errDeletionTransition)
		}
		deletion.discarded++
		if card.PreviousState != domain.RelationshipInvited {
			deletion.removed = append(deletion.removed, repositories.Relationship{ID: card.ID, TutorID: card.TutorID, StudentID: card.StudentID, State: card.PreviousState})
			if card.StudentID != nil {
				discardedLinks = append(discardedLinks, repositories.LinkStudent{Relationship: card.ID, Student: *card.StudentID})
			}
		}
	}
	ended, err := s.endForTutorDeletion(ctx, repos, tutor, now)
	if err != nil {
		return tutorDeletion{}, err
	}
	if deletion.revoked, err = repos.Invitations.RevokeAllOfTutor(ctx, tutor, now); err != nil {
		return tutorDeletion{}, err
	}
	if deletion.expired, err = repos.JoinRequests.ExpireAllOfTutor(ctx, tutor, now); err != nil {
		return tutorDeletion{}, err
	}
	memberships, err := repos.Relationships.DeleteMembershipsOfTutor(ctx, tutor)
	if err != nil {
		return tutorDeletion{}, err
	}
	removed := make(map[domain.RelationshipID]int64, len(memberships))
	for _, relationship := range memberships {
		removed[relationship]++
	}
	for _, link := range ended {
		card := repositories.Relationship{ID: link.ID, TutorID: link.TutorID, StudentID: link.StudentID}
		deletion.ended = append(deletion.ended, ending{link: card, by: domain.EndedByDeletion, memberships: removed[link.ID]})
	}
	if deletion.archived, err = repos.Groups.ArchiveAllOfTutor(ctx, tutor, now); err != nil {
		return tutorDeletion{}, err
	}
	if err := s.channels().ApplyTutorDeletion(ctx, repos, tutor, now); err != nil {
		return tutorDeletion{}, err
	}
	if deletion.lessons, err = s.cancelTutorLessons(ctx, repos, tutor, discardedLinks, audience, now); err != nil {
		return tutorDeletion{}, err
	}
	endedLinks := make([]repositories.Relationship, 0, len(deletion.ended))
	for _, item := range deletion.ended {
		endedLinks = append(endedLinks, item.link)
	}
	if err := homework.ApplyLifecycle(ctx, repos, s.deps.Logger, deletion.removed, endedLinks, false, domain.SubmissionCloseCauseTutorDeleted, now); err != nil {
		return tutorDeletion{}, err
	}
	if err := signalTutorDeletion(ctx, repos, deletion); err != nil {
		return tutorDeletion{}, err
	}
	if err := s.queueTutorDeletedEmails(ctx, repos, &deletion, now); err != nil {
		return tutorDeletion{}, err
	}
	return deletion, nil
}

func nameExportAudience(ctx context.Context, repos repositories.Repositories, user domain.UserID, cause domain.ExportInvalidationCause) error {
	audience, err := repos.Exports.InvalidationAudience(ctx, user)
	if err != nil {
		return err
	}
	return repos.InvalidateExports(cause, audience...)
}

func (s *Service) audienceOfTutor(ctx context.Context, repos repositories.Repositories, tutor domain.UserID) (lessonAudience, error) {
	links, err := repos.Lessons.ActiveAudienceOfTutor(ctx, tutor)
	if err != nil {
		return lessonAudience{}, err
	}
	members, err := repos.Lessons.GroupMembersOfTutor(ctx, tutor)
	if err != nil {
		return lessonAudience{}, err
	}
	audience := lessonAudience{links: make(map[domain.RelationshipID]domain.UserID, len(links)), groups: map[domain.GroupID][]domain.UserID{}}
	for _, link := range links {
		audience.links[link.Relationship] = link.Student
	}
	for _, member := range members {
		audience.groups[member.Group] = append(audience.groups[member.Group], member.Student)
	}
	return audience, nil
}

func (s *Service) cancelTutorLessons(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, discarded []repositories.LinkStudent, audience lessonAudience,
	deletedAt time.Time,
) ([]lessonEffects, error) {
	whole := repositories.EffectScope{Tutor: tutor, WholeTutor: true}
	series, err := s.endSeries(ctx, repos, whole, deletedAt)
	if err != nil {
		return nil, err
	}
	removed := lessonEffects{tutor: tutor, cause: domain.CancelProvisionalRemoved}
	if len(discarded) > 0 {
		links := make([]domain.RelationshipID, 0, len(discarded))
		for _, link := range discarded {
			links = append(links, link.Relationship)
		}
		removed, err = s.cancelLessons(ctx, repos, lessonCancellation{
			scope: repositories.EffectScope{Tutor: tutor, Relationships: links}, cause: domain.CancelProvisionalRemoved, at: deletedAt,
		})
		if err != nil {
			return nil, err
		}
		if _, err := repos.Lessons.DeleteRosterRowsOfLinks(ctx, discarded); err != nil {
			return nil, err
		}
	}
	deleted, err := s.cancelLessons(ctx, repos, lessonCancellation{scope: whole, cause: domain.CancelTutorDeleted, at: deletedAt, audience: audience})
	if err != nil {
		return nil, err
	}
	deleted.series = series
	if err := s.freezeUnderWay(ctx, repos, tutor, audience, deletedAt, &deleted); err != nil {
		return nil, err
	}
	if err := s.closeMeetingsForDeletion(ctx, repos, tutor, audience, deletedAt); err != nil {
		return nil, err
	}
	return []lessonEffects{removed, deleted}, nil
}

func signalTutorDeletion(ctx context.Context, repos repositories.Repositories, deletion tutorDeletion) error {
	links := append([]repositories.Relationship{}, deletion.removed...)
	for _, ended := range deletion.ended {
		links = append(links, ended.link)
	}
	signals := make([]domain.EntitySignal, 0, len(links))
	for _, link := range links {
		if link.StudentID == nil {
			continue
		}
		signals = append(signals, domain.EntitySignal{Users: []domain.UserID{*link.StudentID}, Entity: domain.EntityRelationship, ID: domain.EntityID(link.ID)})
	}
	return repos.Signals.Entities(ctx, signals)
}

func (s *Service) endForTutorDeletion(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, now time.Time,
) ([]repositories.EndedForTutorDeletion, error) {
	transition, allowed := domain.NextRelationshipState(domain.RelationshipActive, domain.CauseTutorDeleted)
	if !allowed || transition.To != domain.RelationshipEnded || transition.EndedBy != domain.EndedByDeletion {
		return nil, fmt.Errorf("end the relationships of tutor %s: %w", tutor, errDeletionTransition)
	}
	return repos.Relationships.EndForTutorDeletion(ctx, tutor, now)
}

func (s *Service) queueTutorDeletedEmails(ctx context.Context, repos repositories.Repositories, deletion *tutorDeletion, now time.Time) error {
	students := make([]domain.UserID, 0, len(deletion.ended))
	for _, ended := range deletion.ended {
		if ended.link.StudentID != nil {
			students = append(students, *ended.link.StudentID)
		}
	}
	if len(students) == 0 {
		return nil
	}
	confirmed, err := repos.Users.ConfirmedAmong(ctx, students)
	if err != nil {
		return err
	}
	if len(confirmed) == 0 {
		return nil
	}
	tutor := hex.EncodeToString(deletion.tutor[:])
	deletedAt := now.UnixMicro()
	rows := make([]repositories.QueuedOutboxRow, 0, len(confirmed))
	for _, student := range confirmed {
		recipient := hex.EncodeToString(student[:])
		payload, err := json.Marshal(domain.TutorDeletedPayload{Tutor: tutor, DeletedAtMicros: deletedAt, Recipient: recipient})
		if err != nil {
			return fmt.Errorf("encode the tutor deleted payload: %w", err)
		}
		id, err := core.NewID[domain.OutboxID](s.deps.Random)
		if err != nil {
			return err
		}
		rows = append(rows, repositories.QueuedOutboxRow{
			ID: id, Payload: payload, IdempotencyKey: fmt.Sprintf("%s:%s:%d:%s", domain.EventTutorDeleted, tutor, deletedAt, recipient),
		})
	}
	queued, err := repos.Outbox.InsertAll(ctx, repositories.NewOutboxRows{
		Lane: domain.LaneEmail, Priority: domain.PriorityNormal, Kind: domain.EventTutorDeleted, NextAttemptAt: now, CreatedAt: now, Rows: rows,
	})
	if err != nil {
		return err
	}
	deletion.emailsQueued = queued
	return nil
}

func (s *Service) announceTutorDeletion(ctx context.Context, deletion tutorDeletion) {
	for _, ended := range deletion.ended {
		s.logEnded(ctx, ended)
	}
	for _, link := range deletion.removed {
		s.logRemoved(ctx, link, removedByTutorDeletion)
	}
	s.logLessonEffects(ctx, deletion.lessons...)
	for _, group := range deletion.archived {
		attributes := append(groupAttributes(deletion.tutor, group), slog.Int("members", 0))
		s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "group.archived", attributes...)
	}
	s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "tutor.deletion_applied", slog.String("tutor_id", deletion.tutor.String()),
		slog.Int("ended", len(deletion.ended)), slog.Int("discarded", deletion.discarded), slog.Int64("invitations_revoked", deletion.revoked),
		slog.Int64("requests_expired", deletion.expired), slog.Int("groups_archived", len(deletion.archived)), slog.Int64("emails_queued", deletion.emailsQueued))
}

func (s *Service) applyStudentDeletion(ctx context.Context, repos repositories.Repositories, student domain.UserID, now time.Time) (accounts.Announce, error) {
	open, err := repos.JoinRequests.OpenTutorsOf(ctx, student)
	if err != nil {
		return nil, err
	}
	waiting, links, err := s.lockStudentForDeletion(ctx, repos, student, open)
	if err != nil {
		return nil, err
	}
	decision, err := s.apply(ctx, repos, student, reclaimPlan{dropLinks: waiting.links, dropRequests: waiting.requests}, domain.CauseStudentDeleted, now)
	if err != nil {
		return nil, err
	}
	expiredFor, err := repos.JoinRequests.ExpireOpenOf(ctx, student, now)
	if err != nil {
		return nil, err
	}
	if _, err := repos.JoinRequests.CloseUnblockedOf(ctx, student, now); err != nil {
		return nil, err
	}
	freed, err := s.unsuppressEach(ctx, repos, expiredFor, now)
	if err != nil {
		return nil, err
	}
	if err := s.lockStudentChannels(ctx, repos, student, links, now); err != nil {
		return nil, err
	}
	if err := nameExportAudience(ctx, repos, student, domain.ExportCauseAccountDeleted); err != nil {
		return nil, err
	}
	if err := s.settleDecidedLessons(ctx, repos, domain.PathRemoval, &decision, now); err != nil {
		return nil, err
	}
	var ended []ending
	for _, link := range links {
		if link.State != domain.RelationshipActive {
			continue
		}
		done, err := s.endLinkWithTiming(ctx, repos, link, domain.CauseStudentDeleted, now, settleEffectsLater)
		if err != nil {
			return nil, err
		}
		ended = append(ended, done)
	}
	endedLinks := make([]repositories.Relationship, 0, len(ended))
	for _, item := range ended {
		endedLinks = append(endedLinks, item.link)
	}
	if err := homework.ApplyLifecycle(ctx, repos, s.deps.Logger, decision.removed, endedLinks, false, domain.SubmissionCloseCauseStudentDeleted, now); err != nil {
		return nil, err
	}
	if _, err := repos.Users.ClearReclaimDeadline(ctx, student, now); err != nil {
		return nil, err
	}
	if err := s.settleDiscardedFinance(ctx, repos, decision.discarded, now); err != nil {
		return nil, err
	}
	return func(ctx context.Context) {
		for _, link := range decision.removed {
			s.logRemoved(ctx, link, removedByStudent)
		}
		for _, done := range ended {
			s.logEnded(ctx, done)
		}
		s.logUnsuppressed(ctx, freed)
	}, nil
}

func (s *Service) lockStudentForDeletion(
	ctx context.Context, repos repositories.Repositories, student domain.UserID, also []domain.UserID,
) (waitingItems, []repositories.Relationship, error) {
	pending, err := repos.Channels.StudentDeletionTutors(ctx, student)
	if err != nil {
		return waitingItems{}, nil, err
	}
	requests, err := repos.JoinRequests.OwnerChoiceOf(ctx, student)
	if err != nil {
		return waitingItems{}, nil, err
	}
	tutors := append(append([]domain.UserID{}, pending...), also...)
	for _, request := range requests {
		tutors = append(tutors, request.TutorID)
	}
	if len(tutors) > 0 {
		if err := repos.TutorProfiles.LockAll(ctx, tutors); err != nil {
			return waitingItems{}, nil, err
		}
	}
	links, err := repos.Relationships.LockForStudentDeletion(ctx, student)
	if err != nil {
		return waitingItems{}, nil, err
	}
	var waiting waitingItems
	for _, link := range links {
		if transition, allowed := domain.NextRelationshipState(link.State, domain.CauseStudentDeleted); allowed && transition.NewCard {
			waiting.links = append(waiting.links, link)
		}
	}
	waiting.requests, err = repos.JoinRequests.OwnerChoiceRowsOf(ctx, student)
	return waiting, links, err
}

func (s *Service) OnAccountPurged(
	ctx context.Context, repos repositories.Repositories, user domain.UserID, role domain.Role, now time.Time,
) (accounts.Announce, error) {
	if role != domain.RoleStudent {
		return accounts.Silent, nil
	}
	tutors, err := repos.Channels.StudentDeletionTutors(ctx, user)
	if err != nil {
		return nil, err
	}
	if len(tutors) > 0 {
		if err := repos.TutorProfiles.LockAll(ctx, tutors); err != nil {
			return nil, err
		}
	}
	links, err := repos.Relationships.LockForStudentDeletion(ctx, user)
	if err != nil {
		return nil, err
	}
	var removed []repositories.Relationship
	var active []repositories.Relationship
	removals := reclaimDecision{}
	for _, link := range links {
		if link.State == domain.RelationshipDiscarded {
			continue
		}
		if link.State == domain.RelationshipActive {
			active = append(active, link)
			continue
		}
		transition, allowed := domain.NextRelationshipState(link.State, domain.CauseStudentPurged)
		if !allowed || !transition.NewCard {
			if err := cardChanged(ctx, repos, link.TutorID, link.ID); err != nil {
				return nil, err
			}
			continue
		}
		fresh, err := s.removeLink(ctx, repos, link, settleEffectsLater, now)
		if err != nil {
			return nil, err
		}
		removed = append(removed, link)
		removals.channels = append(removals.channels, link.ID)
		if link.StudentID != nil {
			removals.discarded = append(removals.discarded, droppedLink{tutor: link.TutorID, to: fresh.ID, link: repositories.LinkStudent{Relationship: link.ID, Student: *link.StudentID}})
		}
	}
	if _, err := repos.JoinRequests.DeleteOfStudent(ctx, user); err != nil {
		return nil, err
	}
	if err := s.lockStudentChannels(ctx, repos, user, links, now); err != nil {
		return nil, err
	}
	if err := repos.Messages.RemoveReactionsBy(ctx, user); err != nil {
		return nil, err
	}
	if err := s.settleDecidedLessons(ctx, repos, domain.PathRemoval, &removals, now); err != nil {
		return nil, err
	}
	var ended []ending
	for _, link := range active {
		done, err := s.endLinkWithTiming(ctx, repos, link, domain.CauseStudentDeleted, now, settleEffectsLater)
		if err != nil {
			return nil, err
		}
		ended = append(ended, done)
	}
	endedLinks := make([]repositories.Relationship, 0, len(ended))
	for _, item := range ended {
		endedLinks = append(endedLinks, item.link)
	}
	if err := repos.Lessons.ErasePurgedStudentNotes(ctx, user); err != nil {
		return nil, err
	}
	if err := homework.ApplyLifecycle(ctx, repos, s.deps.Logger, removed, endedLinks, true, domain.SubmissionCloseCauseStudentPurged, now); err != nil {
		return nil, err
	}
	if err := repos.Relationships.ForgetPurgedStudent(ctx, user, now); err != nil {
		return nil, err
	}
	if err := s.channels().ForgetMember(ctx, repos, user); err != nil {
		return nil, err
	}
	if err := s.settleDiscardedFinance(ctx, repos, removals.discarded, now); err != nil {
		return nil, err
	}
	if err := (finance.Purge{Random: s.deps.Random, Logger: s.deps.Logger}).OnStudentPurged(ctx, repos, user, now); err != nil {
		return nil, err
	}
	return func(ctx context.Context) {
		for _, done := range ended {
			s.logEnded(ctx, done)
		}
		for _, link := range removed {
			s.logRemoved(ctx, link, removedByCleanup)
		}
	}, nil
}

func (s *Service) lockActingTutor(ctx context.Context, repos repositories.Repositories, actor domain.TutorActor) error {
	_, err := s.lockActingTutorIn(ctx, repos, actor, []domain.AccountState{domain.AccountActive})
	return err
}

func (s *Service) lockActingTutorIn(
	ctx context.Context, repos repositories.Repositories, actor domain.TutorActor, accepted []domain.AccountState,
) (time.Time, error) {
	tutor := actor.UserID
	err := repos.TutorProfiles.Lock(ctx, tutor)
	if errors.Is(err, repositories.ErrNotFound) {
		return time.Time{}, accounts.ErrUnauthenticated
	}
	if err != nil {
		return time.Time{}, err
	}

	checkedAt, err := s.deps.Clock.InstantWithin(ctx, repos.TestClock)
	if err != nil {
		return time.Time{}, err
	}
	session, err := repos.Sessions.ByID(ctx, actor.SessionID)
	if errors.Is(err, repositories.ErrNotFound) {
		return time.Time{}, accounts.ErrUnauthenticated
	}
	if err != nil {
		return time.Time{}, err
	}
	if session.UserID != actor.UserID || session.RevokedAt != nil || !checkedAt.Before(session.ExpiresAt) {
		return time.Time{}, accounts.ErrUnauthenticated
	}
	account, err := repos.Users.ByID(ctx, tutor)
	if err != nil {
		return time.Time{}, err
	}
	if !slices.Contains(accepted, account.State) {
		return time.Time{}, accounts.ErrUnauthenticated
	}
	return checkedAt, nil
}

func (s *Service) tutorActive(ctx context.Context, repos repositories.Repositories, tutor domain.UserID) (bool, error) {
	account, err := repos.Users.ByID(ctx, tutor)
	if err != nil {
		return false, err
	}
	return account.State == domain.AccountActive, nil
}

func (s *Service) PurgeBatch(ctx context.Context, repos repositories.Repositories, user domain.UserID, role domain.Role, now time.Time) (int64, error) {
	if role == domain.RoleStudent {
		deleted, err := repos.Programs.PurgeStudentReaders(ctx, user, s.purgeBatchRows())
		if deleted > 0 || err != nil {
			return deleted, err
		}
		deleted, err = (homework.Purge{Random: s.deps.Random, Logger: s.deps.Logger}).StudentBatch(ctx, repos, user, s.purgeBatchRows(), now)
		if err != nil || deleted > 0 {
			return deleted, err
		}
		deleted, err = (finance.Purge{Random: s.deps.Random, Logger: s.deps.Logger}).StudentBatch(ctx, repos, user, s.purgeBatchRows(), now)
		if err != nil || deleted > 0 {
			return deleted, err
		}
		return chat.Release{Random: s.deps.Random, Logger: s.deps.Logger}.PurgeSenderBatch(ctx, repos, user, s.purgeBatchRows(), now)
	}
	return s.PurgeTutorBatch(ctx, repos, user, now)
}

func (s *Service) PurgeTutorBatch(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, now time.Time) (int64, error) {
	if err := repos.TutorProfiles.Lock(ctx, tutor); err != nil {
		return 0, err
	}
	if n, err := repos.Programs.PurgeTutorBatch(ctx, tutor, s.purgeBatchRows()); n > 0 || err != nil {
		return n, err
	}
	steps := []func(context.Context, domain.UserID, int32) (int64, error){
		func(ctx context.Context, tutor domain.UserID, batch int32) (int64, error) {
			return (finance.Purge{Random: s.deps.Random, Logger: s.deps.Logger}).TutorBatch(ctx, repos, tutor, batch, now)
		},
		repos.Finance.PurgeTutorBatch,
		repos.Lessons.DeleteRosterBatchOfTutor,
		repos.Lessons.DeleteBatchOfTutor,
		repos.Lessons.DeleteSeriesBatchOfTutor,
		func(ctx context.Context, tutor domain.UserID, batch int32) (int64, error) {
			return chat.Release{Random: s.deps.Random, Logger: s.deps.Logger}.PurgeTutorReferencesBatch(ctx, repos, tutor, batch, now)
		},
		func(ctx context.Context, tutor domain.UserID, batch int32) (int64, error) {
			return chat.PurgeTutorMessagesBatch(ctx, repos, tutor, batch, now)
		},
		repos.Channels.DeleteMembersBatchOfTutor,
		repos.Channels.DeleteBatchOfTutor,
		repos.DailyUploads.DeleteBatchOfTutor,
		repos.Groups.DeleteMembersBatchOfTutor,
		repos.Groups.DeleteBatchOfTutor,
		repos.Invitations.DeleteBatchOfTutor,
		repos.JoinRequests.DeleteBatchOfTutor,
		repos.Blocked.DeleteBatchOfTutor,
		repos.Relationships.DeleteBatchOfTutor,
		repos.Notifications.DeleteBatchNaming,
	}
	homeworkSteps := (homework.Purge{Random: s.deps.Random, Logger: s.deps.Logger}).TutorSteps()
	bankSteps := (bank.Purge{Random: s.deps.Random, Logger: s.deps.Logger}).TutorSteps()
	librarySteps := (library.Purge{Random: s.deps.Random, Logger: s.deps.Logger}).TutorSteps()
	for _, step := range slices.Concat(homeworkSteps, bankSteps, librarySteps) {
		deleted, err := step(ctx, repos, tutor, s.purgeBatchRows(), now)
		if err != nil || deleted > 0 {
			return deleted, err
		}
	}
	for _, step := range steps {
		deleted, err := step(ctx, tutor, s.purgeBatchRows())
		if err != nil || deleted > 0 {
			return deleted, err
		}
	}
	return 0, nil
}

func (s *Service) purgeBatchRows() int32 {
	if s.deps.PurgeBatchRows > 0 {
		return s.deps.PurgeBatchRows
	}
	return DefaultPurgeBatchRows
}

func (s *Service) lockStudentChannels(ctx context.Context, repos repositories.Repositories, student domain.UserID, links []repositories.Relationship, now time.Time) error {
	groups, err := repos.Groups.LockForStudentDeletion(ctx, student)
	if err != nil {
		return err
	}
	audiences := chat.Audiences{Groups: groups}
	for _, link := range links {
		audiences.Relationships = append(audiences.Relationships, link.ID)
	}
	return s.channels().LockForStudentDeletion(ctx, repos, student, audiences, now)
}

func (s *Service) PurgeStudentHomeworkBatch(ctx context.Context, repos repositories.Repositories, student domain.UserID, now time.Time) (int64, error) {
	return (homework.Purge{Random: s.deps.Random, Logger: s.deps.Logger}).StudentBatch(ctx, repos, student, s.purgeBatchRows(), now)
}
