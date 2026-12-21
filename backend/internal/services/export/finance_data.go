package export

import (
	"context"

	"ovc/backend/internal/schemas"
)

func financeArray[T any](ctx context.Context, stream *jsonStream, key string, read func(context.Context, func(T) error) error) error {
	if err := stream.startArray(key); err != nil {
		return err
	}
	if err := read(ctx, func(item T) error { return writeItem(stream, item) }); err != nil {
		return err
	}
	return stream.raw("]")
}

func (b *tutorBuild) dataFinance(ctx context.Context, stream *jsonStream) error {
	if err := financeArray(ctx, stream, "ledgers", b.source.financeLedgers); err != nil {
		return err
	}
	if err := financeArray(ctx, stream, "ledger_entries", b.source.financeEntries); err != nil {
		return err
	}
	if err := financeArray(ctx, stream, "payment_marks", b.source.financeMarks); err != nil {
		return err
	}
	if err := financeArray(ctx, stream, "finance_records", b.source.financeRecords); err != nil {
		return err
	}
	return financeArray(ctx, stream, "monthly_reports", b.financeReports)
}

func (b *studentBuild) dataFinance(ctx context.Context, stream *jsonStream) error {
	if err := stream.startArray("finance"); err != nil {
		return err
	}
	err := b.source.financeTutors(ctx, func(item schemas.StudentExportFinance) error {
		if stream.items > 0 {
			if err := stream.raw(","); err != nil {
				return err
			}
		}
		stream.items++
		nested := &jsonStream{output: stream.output}
		if err := nested.raw("{"); err != nil {
			return err
		}
		if err := writeField(nested, "tutor", item.Tutor); err != nil {
			return err
		}
		if err := nested.raw(","); err != nil {
			return err
		}
		if err := writeField(nested, "tutor_name", item.TutorName); err != nil {
			return err
		}
		err := financeArray(ctx, nested, "entries", func(ctx context.Context, visit func(schemas.StudentExportFinanceEntry) error) error {
			return b.source.financeEntries(ctx, item.Tutor, visit)
		})
		if err != nil {
			return err
		}
		err = financeArray(ctx, nested, "marks", func(ctx context.Context, visit func(schemas.StudentExportPaymentMark) error) error {
			return b.source.financeMarks(ctx, item.Tutor, visit)
		})
		if err != nil {
			return err
		}
		return nested.raw("}")
	})
	if err != nil {
		return err
	}
	return stream.raw("]")
}
