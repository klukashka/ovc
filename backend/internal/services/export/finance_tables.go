package export

import (
	"context"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/exportformat"
	"ovc/backend/internal/schemas"
)

func calendarCell(value string) (exportformat.Cell, error) {
	if value == "" {
		return exportformat.Empty(), nil
	}
	day, err := time.Parse(time.DateOnly, value)
	if err != nil {
		return exportformat.Empty(), err
	}
	return exportformat.DateOnly(day), nil
}

func moneyCell(value *int64) exportformat.Cell {
	if value == nil {
		return exportformat.Empty()
	}
	return exportformat.Money(*value)
}

func (b *tutorBuild) writeLedger(ctx context.Context, sheet *exportformat.Sheet) error {
	return b.source.financeEntries(ctx, func(e schemas.TutorExportFinanceEntry) error {
		return b.row(sheet, core.ExportSheetLedger, b.date(&e.CreatedAt), exportformat.Text(e.Student), exportformat.Text(string(e.LedgerKind)),
			exportformat.Text(e.Kind), exportformat.Money(e.SignedAmount), b.date(e.StartsAt), exportformat.Text(optional(e.LessonTitle)),
			exportformat.Text(optional(e.ParticipantRelationshipID)), exportformat.Text(optional(e.Reason)), exportformat.Text(optional(e.Note)),
			b.flag(e.NoteVisible), exportformat.Text(e.ID), exportformat.Text(e.LedgerID), exportformat.Text(optional(e.ReversedEntryID)), exportformat.Text(optional(e.TransferID)))
	})
}

func (b *tutorBuild) writePayments(ctx context.Context, sheet *exportformat.Sheet) error {
	write := func(p schemas.TutorExportPaymentRow) error {
		payment, err := calendarCell(optional(p.EntryPaymentDate))
		if err != nil {
			return err
		}
		mark, err := calendarCell(optional(p.MarkPaidOn))
		if err != nil {
			return err
		}
		return b.row(sheet, core.ExportSheetPayments, exportformat.Text(p.Source), exportformat.Text(optional(p.EntryStudent)),
			exportformat.Text(optional(p.EntryID)), exportformat.Text(optional(p.EntryMarkID)), payment,
			moneyCell(p.EntryAmount), exportformat.Text(optional(p.EntryNote)), exportformat.Text(optional(p.MarkStudent)),
			exportformat.Text(optional(p.MarkID)), mark, moneyCell(p.MarkAmount),
			exportformat.Text(optional(p.MarkNote)), exportformat.Text(optional(p.MarkState)), exportformat.Text(optional(p.MarkRejectReason)),
			exportformat.Text(optional(p.MarkPaymentEntryID)))
	}
	err := b.source.financeEntries(ctx, func(e schemas.TutorExportFinanceEntry) error {
		if e.Kind != "payment" {
			return nil
		}
		return write(schemas.TutorExportPaymentRow{Source: "entry", EntryStudent: &e.Student, EntryID: &e.ID, EntryMarkID: e.MarkID,
			EntryPaymentDate: e.PaymentDate, EntryAmount: &e.Amount, EntryNote: e.Note})
	})
	if err != nil {
		return err
	}
	return b.source.financeMarks(ctx, func(m schemas.TutorExportPaymentMark) error {
		state := string(m.State)
		return write(schemas.TutorExportPaymentRow{Source: "mark", MarkStudent: &m.Student, MarkID: &m.ID, MarkPaidOn: &m.PaidOn,
			MarkAmount: &m.Amount, MarkNote: m.Note, MarkState: &state, MarkRejectReason: m.RejectReason, MarkPaymentEntryID: m.PaymentEntryID})
	})
}

func (b *tutorBuild) writeRecords(ctx context.Context, sheet *exportformat.Sheet) error {
	return b.source.financeRecords(ctx, func(r schemas.TutorExportFinanceRecord) error {
		day, err := calendarCell(r.OccurredOn)
		if err != nil {
			return err
		}
		return b.row(sheet, core.ExportSheetRecords, exportformat.Text(string(r.Kind)), day,
			exportformat.Money(r.Amount), exportformat.Text(r.Category), exportformat.Text(optional(r.Note)))
	})
}

func (b *tutorBuild) writeReports(ctx context.Context, sheet *exportformat.Sheet) error {
	return b.financeReports(ctx, func(r schemas.TutorExportFinanceReport) error {
		m := r.Current
		var amount, lessons, unpriced, awaiting *int64
		if f := r.Forecast; f != nil {
			amount, lessons, unpriced, awaiting = &f.Amount, &f.Lessons, &f.Unpriced, &f.AwaitingCharge
		}
		return b.row(sheet, core.ExportSheetReports, exportformat.Text(m.Month), exportformat.Money(m.Earned), exportformat.Money(m.Received),
			exportformat.Money(m.CorrectionsUp), exportformat.Money(m.CorrectionsDown), exportformat.Money(m.OtherIncome),
			exportformat.Money(m.Expenses), exportformat.Money(m.Net), exportformat.Integer(m.Held), exportformat.Integer(m.Cancelled),
			exportformat.Integer(m.LoadMinutes), moneyCell(amount), optionalInteger(lessons), optionalInteger(unpriced), optionalInteger(awaiting))
	})
}

func (b *studentBuild) writeBalanceHistory(ctx context.Context, sheet *exportformat.Sheet) error {
	return b.source.financeTutors(ctx, func(t schemas.StudentExportFinance) error {
		return b.source.financeEntries(ctx, t.Tutor, func(e schemas.StudentExportFinanceEntry) error {
			group := exportformat.Empty()
			if e.Group != nil {
				group = b.flag(*e.Group)
			}
			return b.row(sheet, core.ExportSheetBalanceHistory, exportformat.Text(t.TutorName), b.date(&e.CreatedAt), exportformat.Text(e.Kind),
				exportformat.Money(e.Amount), b.date(e.StartsAt), exportformat.Text(optional(e.LessonTitle)), group, exportformat.Text(optionalCode(e.Attendance)),
				exportformat.Text(optional(e.Reason)), exportformat.Text(optional(e.Note)), exportformat.Text(e.ID), exportformat.Text(optional(e.ReversedEntryID)))
		})
	})
}

func (b *studentBuild) writeStudentMarks(ctx context.Context, sheet *exportformat.Sheet) error {
	return b.source.financeTutors(ctx, func(t schemas.StudentExportFinance) error {
		return b.source.financeMarks(ctx, t.Tutor, func(m schemas.StudentExportPaymentMark) error {
			day, err := calendarCell(m.PaidOn)
			if err != nil {
				return err
			}
			return b.row(sheet, core.ExportSheetStudentMarks, exportformat.Text(t.TutorName), day, exportformat.Money(m.Amount),
				exportformat.Text(optional(m.Note)), exportformat.Text(string(m.State)), exportformat.Text(optional(m.RejectReason)),
				exportformat.Text(m.ID), exportformat.Text(optional(m.PaymentEntryID)))
		})
	})
}
