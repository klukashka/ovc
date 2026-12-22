-- +goose Up
CREATE TABLE video_host (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    phase text NOT NULL DEFAULT 'open' CHECK (phase IN ('open', 'draining', 'stopping', 'off', 'starting')),
    changed_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE SEQUENCE video_activity START 2;
SELECT setval('video_activity', 1);
INSERT INTO video_host (singleton) VALUES (true);

-- +goose StatementBegin
CREATE FUNCTION video_host_activity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    current_phase text;
BEGIN
    SELECT phase INTO STRICT current_phase FROM video_host WHERE singleton FOR SHARE;
    PERFORM nextval('video_activity');
    IF TG_TABLE_NAME = 'meetings' AND TG_OP = 'INSERT' AND current_phase <> 'open' THEN
        RAISE EXCEPTION 'video host admission closed' USING ERRCODE = '55000';
    END IF;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER video_room_activity AFTER INSERT OR DELETE OR UPDATE OF state ON meetings
    FOR EACH ROW EXECUTE FUNCTION video_host_activity();
CREATE TRIGGER video_lesson_activity AFTER INSERT OR DELETE ON lessons
    FOR EACH ROW EXECUTE FUNCTION video_host_activity();
CREATE TRIGGER video_lesson_change AFTER UPDATE OF status, starts_at, duration_minutes ON lessons
    FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.starts_at IS DISTINCT FROM NEW.starts_at
        OR OLD.duration_minutes IS DISTINCT FROM NEW.duration_minutes)
    EXECUTE FUNCTION video_host_activity();

-- +goose Down
ALTER TABLE video_host ADD CONSTRAINT video_host_open CHECK (phase = 'open');
DROP TRIGGER video_lesson_change ON lessons;
DROP TRIGGER video_lesson_activity ON lessons;
DROP TRIGGER video_room_activity ON meetings;
DROP FUNCTION video_host_activity();
DROP SEQUENCE video_activity;
DROP TABLE video_host;
