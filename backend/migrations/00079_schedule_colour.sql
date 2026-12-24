-- +goose Up
ALTER TABLE relationships ADD COLUMN schedule_colour text
    CHECK (schedule_colour IN ('clay', 'slate', 'moss', 'plum', 'ochre', 'teal', 'rust', 'ink'));

-- +goose Down
ALTER TABLE relationships DROP COLUMN schedule_colour;
