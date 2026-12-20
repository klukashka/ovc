-- +goose Up
ALTER TABLE attachments DROP CONSTRAINT attachments_scope_kind_check;
ALTER TABLE attachments ADD CONSTRAINT attachments_scope_kind_check CHECK (
    scope_kind IN ('channel', 'submission', 'relationship')
);
ALTER TABLE attachments DROP CONSTRAINT attachments_context_check;
ALTER TABLE attachments ADD CONSTRAINT attachments_context_check CHECK (
    context IN ('avatar', 'prompt_image', 'library', 'chat', 'answer', 'corrected', 'bank_import', 'receipt')
);
ALTER TABLE attachment_references DROP CONSTRAINT attachment_references_ref_kind_check;
ALTER TABLE attachment_references ADD CONSTRAINT attachment_references_ref_kind_check CHECK (
    ref_kind IN ('message', 'answer', 'review_item', 'material', 'template', 'issue_snapshot', 'lesson', 'series', 'avatar', 'bank_task', 'shared_task', 'payment_mark', 'ledger_entry')
);
ALTER TABLE upload_intents DROP CONSTRAINT upload_intents_capacity_class_check;
ALTER TABLE upload_intents ADD CONSTRAINT upload_intents_capacity_class_check CHECK (
    capacity_class IN ('chat', 'library', 'homework', 'export', 'receipt')
);
ALTER TABLE upload_intent_capacity DROP CONSTRAINT upload_intent_capacity_class_bound;
ALTER TABLE upload_intent_capacity ADD CONSTRAINT upload_intent_capacity_class_bound CHECK (
    (capacity_class = 'chat' AND used BETWEEN 0 AND 4096)
    OR (capacity_class IN ('library', 'homework') AND used BETWEEN 0 AND 1024)
    OR (capacity_class IN ('export', 'receipt') AND used BETWEEN 0 AND 256)
);
INSERT INTO upload_intent_capacity (capacity_class, used) VALUES ('receipt', 0);
CREATE UNIQUE INDEX attachment_references_ledger_entry_idx ON attachment_references (ref_id) WHERE ref_kind = 'ledger_entry';
CREATE INDEX attachments_receipt_allowance_idx ON attachments (uploader_id, scope_id) WHERE context = 'receipt' AND state <> 'deleted';

-- +goose Down
DROP INDEX attachments_receipt_allowance_idx;
DROP INDEX attachment_references_ledger_entry_idx;
DELETE FROM upload_intent_capacity WHERE capacity_class = 'receipt' AND used = 0;
ALTER TABLE attachments DROP CONSTRAINT attachments_scope_kind_check;
ALTER TABLE attachments ADD CONSTRAINT attachments_scope_kind_check CHECK (
    scope_kind IN ('channel', 'submission')
);
ALTER TABLE attachments DROP CONSTRAINT attachments_context_check;
ALTER TABLE attachments ADD CONSTRAINT attachments_context_check CHECK (
    context IN ('avatar', 'prompt_image', 'library', 'chat', 'answer', 'corrected', 'bank_import')
);
ALTER TABLE attachment_references DROP CONSTRAINT attachment_references_ref_kind_check;
ALTER TABLE attachment_references ADD CONSTRAINT attachment_references_ref_kind_check CHECK (
    ref_kind IN ('message', 'answer', 'review_item', 'material', 'template', 'issue_snapshot', 'lesson', 'series', 'avatar', 'bank_task', 'shared_task')
);
ALTER TABLE upload_intents DROP CONSTRAINT upload_intents_capacity_class_check;
ALTER TABLE upload_intents ADD CONSTRAINT upload_intents_capacity_class_check CHECK (
    capacity_class IN ('chat', 'library', 'homework', 'export')
);
ALTER TABLE upload_intent_capacity DROP CONSTRAINT upload_intent_capacity_class_bound;
ALTER TABLE upload_intent_capacity ADD CONSTRAINT upload_intent_capacity_class_bound CHECK (
    (capacity_class = 'chat' AND used BETWEEN 0 AND 4096)
    OR (capacity_class IN ('library', 'homework') AND used BETWEEN 0 AND 1024)
    OR (capacity_class IN ('export') AND used BETWEEN 0 AND 256)
);
