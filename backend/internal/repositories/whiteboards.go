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
	bound, err := r.queries.BindAttachment(ctx, dbgen.BindAttachmentParams{ID: attachment, Now: now})
	if err != nil {
		return done(err, "bind the whiteboard attachment")
	}
	if bound != 1 {
		return ErrUploadTransition
	}
	if err := r.queries.CreateAttachmentReference(ctx, dbgen.CreateAttachmentReferenceParams{
		AttachmentID: attachment, RefKind: domain.ReferenceWhiteboard, RefID: domain.EntityID(attachment), CreatedAt: now,
	}); err != nil {
		return done(err, "reference the whiteboard attachment")
	}
	return done(r.queries.CreateWhiteboard(ctx, dbgen.CreateWhiteboardParams{
		AttachmentID: attachment, TutorID: tutor, SourceLessonID: &lesson, Title: title, CreatedAt: now,
	}), "create a whiteboard")
}

func (r Whiteboards) List(ctx context.Context, tutor domain.UserID) ([]WhiteboardEntry, error) {
	rows, err := r.queries.ListTutorWhiteboards(ctx, tutor)
	return one(rows, err, "list tutor whiteboards")
}

func (r Whiteboards) Count(ctx context.Context, tutor domain.UserID) (int64, error) {
	count, err := r.queries.CountTutorWhiteboards(ctx, tutor)
	return one(count, err, "count tutor whiteboards")
}

func (r Whiteboards) Object(ctx context.Context, tutor domain.UserID, attachment domain.AttachmentID) (WhiteboardObject, error) {
	object, err := r.queries.GetTutorWhiteboardObject(ctx, dbgen.GetTutorWhiteboardObjectParams{
		TutorID: tutor, AttachmentID: attachment,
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

func (r Whiteboards) RemoveBatch(ctx context.Context, tutor domain.UserID, batch int32) ([]domain.AttachmentID, error) {
	ids, err := r.queries.PurgeWhiteboardsBatch(ctx, dbgen.PurgeWhiteboardsBatchParams{TutorID: tutor, BatchSize: batch})
	return one(ids, err, "remove whiteboards in a batch")
}

func (r Whiteboards) RemoveReferences(ctx context.Context, ids []domain.AttachmentID) error {
	return done(r.queries.RemoveWhiteboardReferences(ctx, uuids(ids)), "remove whiteboard references")
}
