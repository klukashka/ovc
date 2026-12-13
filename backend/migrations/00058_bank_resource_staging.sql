-- +goose Up
ALTER TABLE bank_import_pictures
    DROP CONSTRAINT bank_import_pictures_bytes_check,
    DROP CONSTRAINT bank_import_pictures_media_type_check,
    DROP CONSTRAINT bank_import_pictures_size_bytes_check,
    DROP CONSTRAINT bank_import_pictures_position_check,
    ADD CONSTRAINT bank_import_payload CHECK (
        (bytes IS NULL OR octet_length(bytes) = size_bytes)
        AND position BETWEEN 1 AND 30
        AND (
            (media_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif')
                AND size_bytes BETWEEN 1 AND 5000000)
            OR (media_type IN (
                'application/pdf', 'text/plain', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav',
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet',
                'application/vnd.oasis.opendocument.presentation'
            ) AND size_bytes BETWEEN 1 AND 26214400 AND width IS NULL AND height IS NULL)
        )
    );

-- +goose Down
ALTER TABLE bank_import_pictures
    DROP CONSTRAINT bank_import_payload,
    ADD CONSTRAINT bank_import_pictures_bytes_check CHECK (octet_length(bytes) BETWEEN 1 AND 5000000),
    ADD CONSTRAINT bank_import_pictures_media_type_check CHECK (media_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif')),
    ADD CONSTRAINT bank_import_pictures_size_bytes_check CHECK (size_bytes BETWEEN 1 AND 5000000),
    ADD CONSTRAINT bank_import_pictures_position_check CHECK (position BETWEEN 1 AND 30);
