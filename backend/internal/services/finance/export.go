package finance

import (
	"context"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
)

type ExportCursor struct {
	CreatedAt time.Time
	ID        string
}

func exportPage[ID ~[16]byte](before *ExportCursor, limit int32) (repositories.FinanceExportPage[ID], error) {
	page := repositories.FinanceExportPage[ID]{Size: limit}
	if before != nil {
		id, ok := domain.ParseUUID[ID](before.ID)
		if !ok {
			return page, ErrInvalidCursor
		}
		page.BeforeID = &id
		page.BeforeTime = before.CreatedAt
	}
	return page, nil
}

func ExportLedgersIn(ctx context.Context, repos repositories.Repositories, tutor domain.UserID) ([]schemas.TutorExportFinanceLedger, []domain.UserID, error) {
	rows, err := repos.Finance.ExportLedgers(ctx, tutor)
	if err != nil {
		return nil, nil, err
	}
	items := make([]schemas.TutorExportFinanceLedger, 0, len(rows))
	var accounts []domain.UserID
	for _, r := range rows {
		ledger := schemas.FinanceLedger{ID: r.ID.String(), Kind: domain.LedgerKind(r.Kind), OriginRelationshipID: r.OriginRelationshipID.String(), Origin: "own", OpenedAt: r.OpenedAt, Balance: r.Balance}
		if r.OriginRelationshipID != r.AttachedRelationshipID {
			ledger.Origin = "removed"
			if r.OriginReason != nil && *r.OriginReason == domain.DiscardMerged {
				ledger.Origin = "merged"
			}
		}
		item := schemas.TutorExportFinanceLedger{FinanceLedger: ledger, AttachedRelationshipID: r.AttachedRelationshipID.String()}
		if r.State == domain.RelationshipDiscarded {
			label := domain.ErasedLedgerLabel(r.DiscardReason)
			item.Label = &label
		} else {
			item.Name = r.DisplayName
		}
		if r.StudentID != nil {
			accounts = append(accounts, *r.StudentID)
		}
		items = append(items, item)
	}
	return items, accounts, nil
}

func exportEntry(r repositories.ExportEntry) schemas.TutorExportFinanceEntry {
	e := entry(r.LedgerEntry)
	item := schemas.TutorExportFinanceEntry{
		ID: e.ID, LedgerID: e.LedgerID, Kind: e.Kind, Amount: e.Amount, Direction: e.Direction,
		LessonID: e.LessonID, ParticipantRelationshipID: e.ParticipantRelationshipID, ReversedEntryID: e.ReversedEntryID,
		TransferID: e.TransferID, UndoesTransferID: e.UndoesTransferID, Reason: e.Reason, Note: e.Note, NoteVisible: e.NoteVisible,
		AuthorID: e.AuthorID, PaymentDate: e.PaymentDate, CreatedAt: e.CreatedAt, LedgerKind: domain.LedgerKind(r.LedgerKind),
		SignedAmount: r.SignedAmount, LessonTitle: r.LessonTitle, ReversedAt: r.ReversalTime, StartsAt: r.StartsAt,
	}
	if r.UndoTime != nil {
		item.ReversedAt = r.UndoTime
	}
	if r.State == domain.RelationshipDiscarded {
		item.Student = string(domain.ErasedLedgerLabel(r.DiscardReason))
		item.CanUndo = item.Kind == "fine" && item.ReversedAt == nil
		return item
	}
	item.Student = *r.DisplayName
	if item.ReversedAt == nil {
		switch item.Kind {
		case "payment", "correction", "fine":
			item.CanUndo = true
		case "transfer_out":
			item.CanUndo = item.UndoesTransferID == nil && r.HasRecipient
		}
	}
	if r.MarkID != "" {
		item.MarkID = &r.MarkID
	}
	return item
}

func ExportEntriesIn(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, before *ExportCursor, limit int32) ([]schemas.TutorExportFinanceEntry, []domain.UserID, error) {
	page, err := exportPage[domain.LedgerEntryID](before, limit)
	if err != nil {
		return nil, nil, err
	}
	rows, err := repos.Finance.ExportEntries(ctx, tutor, page)
	if err != nil {
		return nil, nil, err
	}
	items := make([]schemas.TutorExportFinanceEntry, 0, len(rows))
	var accounts []domain.UserID
	for _, r := range rows {
		items = append(items, exportEntry(r))
		if r.StudentID != nil {
			accounts = append(accounts, *r.StudentID)
		}
		if r.LedgerEntry.AuthorID != nil {
			accounts = append(accounts, *r.LedgerEntry.AuthorID)
		}
	}
	return items, accounts, nil
}

func ExportRecordsIn(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, before *ExportCursor, limit int32) ([]schemas.TutorExportFinanceRecord, []domain.UserID, error) {
	page, err := exportPage[domain.FinanceRecordID](before, limit)
	if err != nil {
		return nil, nil, err
	}
	rows, err := repos.Finance.ExportRecords(ctx, tutor, page)
	if err != nil {
		return nil, nil, err
	}
	items := make([]schemas.TutorExportFinanceRecord, 0, len(rows))
	for _, r := range rows {
		v := recordView(r)
		items = append(items, schemas.TutorExportFinanceRecord{
			ID: v.ID, Kind: v.Kind, Amount: v.Amount, OccurredOn: v.OccurredOn, Category: v.Category, Note: v.Note,
			Version: v.Version, CreatedAt: v.CreatedAt, UpdatedAt: v.UpdatedAt,
		})
	}
	return items, []domain.UserID{tutor}, nil
}

func ExportMarksIn(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, before *ExportCursor, limit int32) ([]schemas.TutorExportPaymentMark, []domain.UserID, error) {
	page, err := exportPage[domain.PaymentMarkID](before, limit)
	if err != nil {
		return nil, nil, err
	}
	rows, err := repos.Finance.ExportMarks(ctx, tutor, page)
	if err != nil {
		return nil, nil, err
	}
	items := make([]schemas.TutorExportPaymentMark, 0, len(rows))
	var accounts []domain.UserID
	for _, r := range rows {
		v := paymentMark(r.PaymentMark)
		items = append(items, schemas.TutorExportPaymentMark{
			ID: v.ID, PaidOn: v.PaidOn, Amount: v.Amount, Note: v.Note, State: v.State, RejectReason: v.RejectReason,
			DecidedAt: v.DecidedAt, CreatedAt: v.CreatedAt, PaymentEntryID: v.PaymentEntryID,
			RelationshipID: r.PaymentMark.RelationshipID.String(), Student: *r.DisplayName,
		})
		accounts = append(accounts, r.PaymentMark.StudentID)
	}
	return items, accounts, nil
}

func ExportStudentMarksIn(ctx context.Context, repos repositories.Repositories, student domain.UserID, subject schemas.StudentFinanceTutor, before *ExportCursor, limit int32) ([]schemas.StudentExportPaymentMark, []domain.UserID, error) {
	scope, err := activeExportBalance(ctx, repos.Finance, student, subject)
	if err != nil {
		return nil, nil, err
	}
	page, err := exportPage[domain.PaymentMarkID](before, limit)
	if err != nil {
		return nil, nil, err
	}
	rows, err := repos.Finance.ExportStudentMarks(ctx, student, scope, page)
	if err != nil {
		return nil, nil, err
	}
	items := make([]schemas.StudentExportPaymentMark, 0, len(rows))
	for _, r := range rows {
		v := paymentMark(r)
		items = append(items, schemas.StudentExportPaymentMark{
			ID: v.ID, PaidOn: v.PaidOn, Amount: v.Amount, Note: v.Note, State: v.State, RejectReason: v.RejectReason,
			DecidedAt: v.DecidedAt, CreatedAt: v.CreatedAt, PaymentEntryID: v.PaymentEntryID,
		})
	}
	return items, []domain.UserID{scope.TutorID}, nil
}
