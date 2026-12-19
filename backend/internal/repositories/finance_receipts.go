package repositories

import (
	"context"

	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

func (r Finance) ReceiptLinks(ctx context.Context, kind domain.ReferenceKind, items []domain.EntityID) (map[domain.EntityID]domain.AttachmentID, error) {
	links := make(map[domain.EntityID]domain.AttachmentID)
	if len(items) == 0 {
		return links, nil
	}
	rows, err := r.queries.FinanceReceiptLinks(ctx, dbgen.FinanceReceiptLinksParams{RefKind: kind, Items: uuids(items)})
	if err != nil {
		return nil, done(err, "list finance receipt references")
	}
	for _, row := range rows {
		links[row.RefID] = row.AttachmentID
	}
	return links, nil
}

func (r Finance) MarkReceiptTutor(ctx context.Context, student domain.UserID, id domain.PaymentMarkID) (domain.UserID, error) {
	tutor, err := r.queries.StudentMarkReceiptTutor(ctx, dbgen.StudentMarkReceiptTutorParams{ID: id, StudentID: student})
	return one(tutor, err, "find receipt quota holder")
}

func (r Finance) RemoveMarkReceipts(ctx context.Context, ids []domain.PaymentMarkID) ([]domain.AttachmentID, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	rows, err := r.queries.RemoveMarkReceipts(ctx, uuids(ids))
	return one(rows, err, "remove payment mark receipts")
}

func (r Finance) StudentReceiptBatch(ctx context.Context, student domain.UserID, batch int32) ([]domain.AttachmentID, []domain.UserID, error) {
	rows, err := r.queries.StudentReceiptBatch(ctx, dbgen.StudentReceiptBatchParams{UploaderID: &student, BatchSize: batch})
	if err != nil {
		return nil, nil, done(err, "list student receipts")
	}
	ids := make([]domain.AttachmentID, 0, len(rows))
	tutors := make([]domain.UserID, 0, len(rows))
	for _, row := range rows {
		ids = append(ids, row.ID)
		tutors = append(tutors, row.UserID)
	}
	return ids, tutors, nil
}

func (r Finance) TutorReceiptBatch(ctx context.Context, tutor domain.UserID, batch int32) ([]domain.AttachmentID, error) {
	rows, err := r.queries.TutorReceiptBatch(ctx, dbgen.TutorReceiptBatchParams{QuotaTutorID: &tutor, BatchSize: batch})
	return one(rows, err, "list tutor receipts")
}

func (r Finance) RemoveReceiptLinks(ctx context.Context, kind domain.ReferenceKind, ids []domain.AttachmentID) ([]domain.AttachmentID, error) {
	rows, err := r.queries.RemoveFinanceReceiptLinks(ctx, dbgen.RemoveFinanceReceiptLinksParams{RefKind: kind, Uploads: uuids(ids)})
	return one(rows, err, "remove receipt references")
}
