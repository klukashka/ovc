-- +goose Up
ALTER TABLE outbox DROP CONSTRAINT outbox_lane_check;
ALTER TABLE outbox ADD CONSTRAINT outbox_lane_check
    CHECK (lane IN ('email', 'provider_call', 'recording_copy', 'storage_delete', 'push'));

CREATE TABLE push_series_operations (
    id uuid PRIMARY KEY,
    affected_lessons jsonb NOT NULL CHECK (
        jsonb_typeof(affected_lessons) = 'array' AND jsonb_array_length(affected_lessons) BETWEEN 1 AND 3000
    )
);
CREATE INDEX outbox_push_operation_pending_idx ON outbox ((payload->>'operation'))
    WHERE lane = 'push' AND status IN ('pending', 'in_progress') AND payload ? 'operation';

CREATE TABLE push_fan_out_receipts (
    outbox_id uuid PRIMARY KEY REFERENCES outbox (id) ON DELETE CASCADE
);

-- +goose Down
DROP INDEX outbox_push_operation_pending_idx;
DROP TABLE push_fan_out_receipts;
DROP TABLE push_series_operations;
DELETE FROM outbox WHERE lane = 'push';
ALTER TABLE outbox DROP CONSTRAINT outbox_lane_check;
ALTER TABLE outbox ADD CONSTRAINT outbox_lane_check
    CHECK (lane IN ('email', 'provider_call', 'recording_copy', 'storage_delete'));
