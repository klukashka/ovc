package repositories

import (
	"context"
	"time"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type (
	PaymentMark    = dbgen.PaymentMark
	StudentBalance = dbgen.StudentFinanceBalancesRow
	StudentEntry   = dbgen.StudentFinanceEntriesRow
)

func (r Finance) StudentBalances(ctx context.Context, student domain.UserID, tutor *domain.UserID) ([]StudentBalance, error) {
	params := dbgen.StudentFinanceBalancesParams{StudentID: student, AllTutors: tutor == nil}
	if tutor != nil {
		params.TutorID = *tutor
	}
	rows, err := r.queries.StudentFinanceBalances(ctx, params)
	return rows, done(err, "read active shared balances")
}

type StudentEntryRange struct {
	StudentID  domain.UserID
	LedgerID   domain.LedgerID
	Start, End time.Time
}

func (r Finance) StudentEntries(ctx context.Context, scope StudentEntryRange, before *domain.LedgerEntryID, limit int32) ([]StudentEntry, error) {
	params := dbgen.StudentFinanceEntriesParams{
		StudentID: scope.StudentID, LedgerID: scope.LedgerID, RangeStart: scope.Start, RangeEnd: scope.End,
		FirstPage: before == nil, BeforeID: optionalUUID(before), PageSize: limit,
	}
	if before != nil {
		at, err := r.queries.StudentFinanceCursor(ctx, dbgen.StudentFinanceCursorParams{
			LedgerID: scope.LedgerID, EntryID: *before, RangeStart: scope.Start, RangeEnd: scope.End,
		})
		if _, err = one(at, err, "resolve shared entry cursor"); err != nil {
			return nil, err
		}
		params.BeforeTime = at
	}
	rows, err := r.queries.StudentFinanceEntries(ctx, params)
	return rows, done(err, "read shared entries")
}

func (r Finance) StudentPaymentMarks(ctx context.Context, student domain.UserID, scope StudentBalance, first, last domain.LocalDate) ([]PaymentMark, error) {
	rows, err := r.queries.StudentPaymentMarks(ctx, dbgen.StudentPaymentMarksParams{
		StudentID: student, TutorID: scope.TutorID, RelationshipID: scope.RelationshipID, FirstDay: pgDate(first), LastDay: pgDate(last),
	})
	return rows, done(err, "read student payment marks")
}

func (r Finance) TutorPaymentMarks(ctx context.Context, tutor domain.UserID, id domain.RelationshipID, state domain.PaymentMarkState) ([]PaymentMark, error) {
	rows, err := r.queries.TutorPaymentMarks(ctx, dbgen.TutorPaymentMarksParams{
		TutorID: tutor, RelationshipID: id, AllStates: state == "", State: state,
	})
	return rows, done(err, "read tutor payment marks")
}
