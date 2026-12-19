package repositories

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type NewPaymentMark = dbgen.InsertPaymentMarkParams
type PaymentMarkDecision = dbgen.DecidePaymentMarkParams
type MarkDeletionCard = dbgen.LockMarkDeletionCardRow

func (r Finance) LockMarkStudent(ctx context.Context, student domain.UserID) (domain.AccountState, error) {
	state, err := r.queries.LockMarkStudent(ctx, student)
	return one(state, err, "lock payment mark student")
}

func (r Finance) LockMarkCreationCard(ctx context.Context, student, tutor domain.UserID) (domain.RelationshipID, error) {
	id, err := r.queries.LockMarkCreationCard(ctx, dbgen.LockMarkCreationCardParams{TutorID: tutor, StudentID: &student})
	return one(id, err, "lock payment mark creation card")
}

func (r Finance) LockMarkDeletionCard(ctx context.Context, student domain.UserID, id domain.PaymentMarkID) (MarkDeletionCard, error) {
	row, err := r.queries.LockMarkDeletionCard(ctx, dbgen.LockMarkDeletionCardParams{StudentID: student, ID: id})
	return one(row, err, "lock payment mark deletion card")
}

func (r Finance) LockMarkDecisionCard(ctx context.Context, tutor domain.UserID, id domain.PaymentMarkID) (domain.RelationshipID, error) {
	card, err := r.queries.LockMarkDecisionCard(ctx, dbgen.LockMarkDecisionCardParams{TutorID: tutor, ID: id})
	return one(card, err, "lock payment mark decision card")
}

func (r Finance) CountPendingMarks(ctx context.Context, tutor domain.UserID, card domain.RelationshipID) (int64, error) {
	count, err := r.queries.CountPendingPaymentMarks(ctx, dbgen.CountPendingPaymentMarksParams{TutorID: tutor, RelationshipID: card})
	return one(count, err, "count pending payment marks")
}

func (r Finance) InsertMark(ctx context.Context, mark NewPaymentMark, date time.Time) (PaymentMark, error) {
	mark.PaidOn = pgtype.Date{Time: date, Valid: true}
	row, err := r.queries.InsertPaymentMark(ctx, mark)
	return one(row, err, "insert payment mark")
}

func (r Finance) LockPaymentMark(ctx context.Context, tutor domain.UserID, card domain.RelationshipID, id domain.PaymentMarkID) (PaymentMark, error) {
	row, err := r.queries.LockPaymentMark(ctx, dbgen.LockPaymentMarkParams{TutorID: tutor, RelationshipID: card, ID: id})
	return one(row, err, "lock payment mark")
}

func (r Finance) DeletePaymentMark(ctx context.Context, student domain.UserID, id domain.PaymentMarkID) error {
	count, err := r.queries.DeletePaymentMark(ctx, dbgen.DeletePaymentMarkParams{StudentID: student, ID: id})
	if err != nil {
		return done(err, "delete payment mark")
	}
	if count != 1 {
		return ErrNotFound
	}
	return nil
}

func (r Finance) DecidePaymentMark(ctx context.Context, decision PaymentMarkDecision) (PaymentMark, error) {
	row, err := r.queries.DecidePaymentMark(ctx, decision)
	return one(row, err, "decide payment mark")
}

func (r Finance) SaveMarkRequest(ctx context.Context, request FinanceRequest, hash []byte, id domain.PaymentMarkID, now time.Time) error {
	return done(r.queries.SaveFinanceRequest(ctx, dbgen.SaveFinanceRequestParams{
		CallerID: request.CallerID, Route: request.Route, Key: request.Key,
		RequestSha256: hash, ResultIds: uuids([]domain.PaymentMarkID{id}), CreatedAt: now,
	}), "save payment mark request")
}
