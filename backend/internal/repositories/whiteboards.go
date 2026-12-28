package repositories

import (
	"context"
	"time"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type Whiteboards struct {
	queries *dbgen.Queries
}

type WhiteboardEntry = dbgen.ListTutorWhiteboardsRow
type WhiteboardObject = dbgen.GetTutorWhiteboardObjectRow

func (r Whiteboards) Create(ctx context.Context, tutor domain.UserID, lesson domain.LessonID, attachment domain.AttachmentID, title string, now time.Time) error {
	id := domain.WhiteboardID(attachment)
	if err := r.bindRevision(ctx, id, attachment, now); err != nil {
		return err
	}
	return done(r.queries.CreateWhiteboard(ctx, dbgen.CreateWhiteboardParams{
		ID: id, AttachmentID: attachment, TutorID: tutor, SourceLessonID: &lesson, Title: title, CreatedAt: now,
	}), "create a whiteboard")
}

func (r Whiteboards) bindRevision(ctx context.Context, id domain.WhiteboardID, attachment domain.AttachmentID, now time.Time) error {
	bound, err := r.queries.BindAttachment(ctx, dbgen.BindAttachmentParams{ID: attachment, Now: now})
	if err != nil {
		return done(err, "bind the whiteboard attachment")
	}
	if bound != 1 {
		return ErrUploadTransition
	}
	return done(r.queries.CreateAttachmentReference(ctx, dbgen.CreateAttachmentReferenceParams{
		AttachmentID: attachment, RefKind: domain.ReferenceWhiteboard, RefID: domain.EntityID(id), CreatedAt: now,
	}), "reference the whiteboard attachment")
}

func (r Whiteboards) ReplaceRevision(
	ctx context.Context, tutor domain.UserID, id domain.WhiteboardID, revision int64,
	attachment domain.AttachmentID, title string, now time.Time,
) (bool, error) {
	replaced, err := r.queries.ReplaceWhiteboardRevision(ctx, dbgen.ReplaceWhiteboardRevisionParams{
		TutorID: tutor, ID: id, Revision: revision, AttachmentID: attachment, Title: title,
	})
	if err != nil || replaced != 1 {
		return false, done(err, "replace the whiteboard revision")
	}
	if err := r.bindRevision(ctx, id, attachment, now); err != nil {
		return false, err
	}
	return true, nil
}

func (r Whiteboards) List(ctx context.Context, tutor domain.UserID) ([]WhiteboardEntry, error) {
	rows, err := r.queries.ListTutorWhiteboards(ctx, tutor)
	return one(rows, err, "list tutor whiteboards")
}

type WhiteboardCounts = dbgen.CountTutorWhiteboardsRow

func (r Whiteboards) Count(ctx context.Context, tutor domain.UserID) (WhiteboardCounts, error) {
	count, err := r.queries.CountTutorWhiteboards(ctx, tutor)
	return one(count, err, "count tutor whiteboards")
}

func (r Whiteboards) Object(ctx context.Context, tutor domain.UserID, id domain.WhiteboardID) (WhiteboardObject, error) {
	object, err := r.queries.GetTutorWhiteboardObject(ctx, dbgen.GetTutorWhiteboardObjectParams{
		TutorID: tutor, ID: id,
	})
	return one(object, err, "get a tutor whiteboard object")
}

type WhiteboardSession = dbgen.ResolveWhiteboardSessionRow

func (r Whiteboards) BindSession(ctx context.Context, meeting domain.MeetingID, session domain.SessionID, participant domain.ParticipantID, digest []byte) error {
	return done(r.queries.BindWhiteboardSession(ctx, dbgen.BindWhiteboardSessionParams{
		MeetingID: meeting, SessionID: session, ParticipantID: participant, BrowserProofDigest: digest,
	}), "bind a whiteboard room session")
}

func (r Whiteboards) Participant(ctx context.Context, meeting domain.MeetingID, session domain.SessionID) (dbgen.GetWhiteboardSessionParticipantRow, error) {
	participant, err := r.queries.GetWhiteboardSessionParticipant(ctx, dbgen.GetWhiteboardSessionParticipantParams{
		MeetingID: meeting, SessionID: session,
	})
	return one(participant, err, "get a whiteboard session participant")
}

func (r Whiteboards) ResolveSession(ctx context.Context, meeting domain.ProviderMeetingID, created domain.ProviderCreateTime, participant domain.ParticipantID) (WhiteboardSession, error) {
	binding, err := r.queries.ResolveWhiteboardSession(ctx, dbgen.ResolveWhiteboardSessionParams{
		ProviderMeetingID: meeting, CreateTime: &created, ParticipantID: participant,
	})
	return one(binding, err, "resolve a whiteboard room session")
}

func (r Whiteboards) LessonCopy(
	ctx context.Context, tutor domain.UserID, lesson domain.LessonID, original domain.WhiteboardID,
) (domain.WhiteboardID, error) {
	id, err := r.queries.GetWhiteboardLessonCopy(ctx, dbgen.GetWhiteboardLessonCopyParams{
		TutorID: tutor, SourceLessonID: &lesson, CopiedFromID: &original,
	})
	return one(id, err, "find a whiteboard copy in a lesson")
}

func (r Whiteboards) Copy(
	ctx context.Context, tutor domain.UserID, lesson domain.LessonID, id, original domain.WhiteboardID,
	attachment domain.AttachmentID, title string, now time.Time,
) error {
	if err := r.queries.CopyWhiteboardToLesson(ctx, dbgen.CopyWhiteboardToLessonParams{
		ID: id, AttachmentID: attachment, TutorID: tutor, SourceLessonID: &lesson, CopiedFromID: &original, Title: title, CreatedAt: now,
	}); err != nil {
		return done(err, "copy a whiteboard to a lesson")
	}
	return done(r.queries.CreateAttachmentReference(ctx, dbgen.CreateAttachmentReferenceParams{
		AttachmentID: attachment, RefKind: domain.ReferenceWhiteboard, RefID: domain.EntityID(id), CreatedAt: now,
	}), "pin the lesson's whiteboard copy")
}

type RemovedWhiteboard = dbgen.PurgeWhiteboardsBatchRow

func (r Whiteboards) RemoveBatch(ctx context.Context, tutor domain.UserID, batch int32) ([]RemovedWhiteboard, error) {
	rows, err := r.queries.PurgeWhiteboardsBatch(ctx, dbgen.PurgeWhiteboardsBatchParams{TutorID: tutor, BatchSize: batch})
	return one(rows, err, "remove whiteboards in a batch")
}

func (r Whiteboards) RemoveReference(ctx context.Context, id domain.WhiteboardID, attachment domain.AttachmentID) error {
	return done(r.queries.RemoveWhiteboardReference(ctx, dbgen.RemoveWhiteboardReferenceParams{
		RefID: domain.EntityID(id), AttachmentID: attachment,
	}), "remove a whiteboard reference")
}

func (r Whiteboards) DeleteCopy(ctx context.Context, tutor domain.UserID, id domain.WhiteboardID) (domain.AttachmentID, error) {
	attachment, err := r.queries.DeleteTutorWhiteboardCopy(ctx, dbgen.DeleteTutorWhiteboardCopyParams{TutorID: tutor, ID: id})
	return one(attachment, err, "delete a tutor's whiteboard copy")
}

func (r Whiteboards) ReplacementCredit(ctx context.Context, tutor domain.UserID, id domain.WhiteboardID, revision int64) (int64, error) {
	credit, err := r.queries.WhiteboardReplacementCredit(ctx, dbgen.WhiteboardReplacementCreditParams{TutorID: tutor, ID: id, Revision: revision})
	return one(credit, err, "read the releasable charge for a whiteboard revision")
}
