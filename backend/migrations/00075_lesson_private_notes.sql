-- +goose Up
ALTER TABLE lessons ADD COLUMN private_note text NOT NULL DEFAULT '' CHECK (char_length(private_note) <= 2000);

-- +goose Down
ALTER TABLE lessons DROP COLUMN private_note;
