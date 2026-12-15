-- +goose Up
CREATE TABLE program_materials (
    program_id uuid NOT NULL,
    lesson_id uuid NOT NULL,
    material_id uuid NOT NULL REFERENCES materials (id) ON DELETE CASCADE,
    attachment_id uuid NOT NULL REFERENCES attachments (id) ON DELETE CASCADE,
    title text NOT NULL,
    position bigint NOT NULL,
    published boolean NOT NULL,
    PRIMARY KEY (program_id, lesson_id, published, material_id),
    FOREIGN KEY (program_id, lesson_id) REFERENCES program_lessons(program_id,id) ON DELETE CASCADE
);
CREATE INDEX program_materials_source_idx ON program_materials(material_id);
CREATE INDEX program_materials_attachment_idx ON program_materials(attachment_id);
-- +goose Down
ALTER TABLE program_materials ADD CONSTRAINT program_materials_empty CHECK (false);
DROP TABLE program_materials;
