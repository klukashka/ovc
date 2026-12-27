-- +goose Up
ALTER TABLE outbox DROP CONSTRAINT outbox_lane_check;
ALTER TABLE outbox ADD CONSTRAINT outbox_lane_check
    CHECK (lane IN ('email', 'provider_call', 'recording_copy', 'storage_delete', 'push'));

CREATE TABLE push_series_operations (
    id uuid PRIMARY KEY,
    affected_lessons jsonb NOT NULL CHECK (jsonb_typeof(affected_lessons) = 'array'),
    created_at timestamptz NOT NULL
);
CREATE INDEX push_series_operations_created_at_idx ON push_series_operations (created_at);

CREATE TABLE push_fan_out_receipts (
    outbox_id uuid PRIMARY KEY REFERENCES outbox (id) ON DELETE CASCADE
);

-- +goose Down
DROP TABLE push_fan_out_receipts;
DROP TABLE push_series_operations;
DELETE FROM outbox WHERE lane = 'push';
ALTER TABLE outbox DROP CONSTRAINT outbox_lane_check;
ALTER TABLE outbox ADD CONSTRAINT outbox_lane_check
    CHECK (lane IN ('email', 'provider_call', 'recording_copy', 'storage_delete'));
