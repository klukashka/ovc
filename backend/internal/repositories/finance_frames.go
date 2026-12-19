package repositories

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

func (r Finance) LedgerReaders(ctx context.Context, tutor domain.UserID, ids []domain.LedgerID) (map[domain.LedgerID]domain.UserID, error) {
	rows, err := r.queries.ActiveLedgerReaders(ctx, dbgen.ActiveLedgerReadersParams{TutorID: tutor, LedgerIds: uuids(ids)})
	if err != nil {
		return nil, err
	}
	readers := make(map[domain.LedgerID]domain.UserID, len(rows))
	for _, row := range rows {
		if row.StudentID != nil {
			readers[row.ID] = *row.StudentID
		}
	}
	return readers, nil
}

func (r Finance) MarkReader(ctx context.Context, tutor domain.UserID, card domain.RelationshipID) (*domain.UserID, error) {
	student, err := r.queries.ActiveMarkReader(ctx, dbgen.ActiveMarkReaderParams{TutorID: tutor, ID: card})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return student, err
}

func (r Finance) HasVisibleAttendance(ctx context.Context, ledger domain.LedgerID, row Attendance, markChanged bool) (bool, error) {
	return r.queries.HasVisibleAttendance(ctx, dbgen.HasVisibleAttendanceParams{
		TutorID: row.TutorID, LedgerID: ledger, LessonID: &row.LessonID, ParticipantRelationshipID: &row.RelationshipID, MarkChanged: markChanged,
	})
}
