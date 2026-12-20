package repositories

import (
	"context"
	"time"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type RemovedPaymentMark struct {
	Student *domain.UserID
	ID      domain.PaymentMarkID
}

func (r Finance) RejectedMarkTutors(ctx context.Context, before time.Time, skipped []domain.UserID) ([]domain.UserID, error) {
	rows, err := r.queries.RejectedMarkTutors(ctx, dbgen.RejectedMarkTutorsParams{BeforeAt: &before, Skipped: uuids(skipped)})
	return one(rows, err, "list tutors with expired rejected marks")
}

func (r Finance) LockRejectedMarks(ctx context.Context, tutor domain.UserID, before time.Time) ([]RemovedPaymentMark, error) {
	cards, err := r.queries.LockRejectedMarkCards(ctx, dbgen.LockRejectedMarkCardsParams{TutorID: tutor, BeforeAt: &before})
	if err != nil {
		return nil, done(err, "lock expired rejected marks' relationships")
	}
	ids := make([]domain.RelationshipID, 0, len(cards))
	readers := make(map[domain.RelationshipID]*domain.UserID, len(cards))
	for _, card := range cards {
		ids = append(ids, card.ID)
		if card.State == domain.RelationshipActive {
			readers[card.ID] = card.StudentID
		}
	}
	rows, err := r.queries.LockRejectedMarks(ctx, dbgen.LockRejectedMarksParams{TutorID: tutor, BeforeAt: &before, Cards: uuids(ids)})
	if err != nil {
		return nil, done(err, "lock expired rejected marks")
	}
	removed := make([]RemovedPaymentMark, 0, len(rows))
	for _, row := range rows {
		mark := RemovedPaymentMark{ID: row.ID}
		if student := readers[row.RelationshipID]; student != nil && *student == row.StudentID {
			mark.Student = student
		}
		removed = append(removed, mark)
	}
	return removed, nil
}

func (r Finance) PurgeStudentMarks(ctx context.Context, student domain.UserID) error {
	return done(r.queries.PurgeStudentMarks(ctx, student), "purge student's payment marks")
}

func (r Finance) DeleteRejectedMarks(ctx context.Context, tutor domain.UserID, ids []domain.PaymentMarkID) error {
	return done(r.queries.DeleteRejectedMarks(ctx, dbgen.DeleteRejectedMarksParams{TutorID: tutor, Marks: uuids(ids)}), "delete expired rejected marks")
}
