-- +goose Up
ALTER TABLE lesson_series
    ADD COLUMN interval_weeks smallint NOT NULL DEFAULT 1 CHECK (interval_weeks BETWEEN 1 AND 52),
    ADD COLUMN cycle_origin date CHECK (cycle_origin IS NULL OR cycle_origin <= first_date),
    DROP CONSTRAINT lesson_series_end_xor,
    ADD CONSTRAINT lesson_series_end_exclusive CHECK (num_nonnulls(end_date, count) <= 1);

-- +goose Down
ALTER TABLE lesson_series ADD CONSTRAINT lesson_series_weekly_only CHECK (interval_weeks = 1);
ALTER TABLE lesson_series
    ADD CONSTRAINT lesson_series_end_xor CHECK (num_nonnulls(end_date, count) = 1),
    DROP CONSTRAINT lesson_series_end_exclusive,
    DROP COLUMN cycle_origin,
    DROP COLUMN interval_weeks;
