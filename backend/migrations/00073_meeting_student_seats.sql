-- +goose Up
ALTER TABLE meetings ADD CONSTRAINT meetings_closed_before_seat_change CHECK (state = 'closed');
ALTER TABLE meetings DROP CONSTRAINT meetings_closed_before_seat_change;

CREATE TABLE meeting_student_seats (
    meeting_id uuid NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,
    seat_number smallint NOT NULL CHECK (seat_number BETWEEN 1 AND 10),
    participant_id uuid REFERENCES lesson_participants (participant_id) ON DELETE SET NULL,
    PRIMARY KEY (meeting_id, seat_number),
    UNIQUE (meeting_id, participant_id)
);

CREATE INDEX meeting_student_seats_participant_idx ON meeting_student_seats (participant_id);

-- +goose StatementBegin
CREATE FUNCTION release_meeting_student_seats() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM meeting_student_seats WHERE meeting_id = NEW.id;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER release_meeting_student_seats AFTER UPDATE OF state ON meetings
    FOR EACH ROW WHEN (NEW.state = 'closed' AND OLD.state <> 'closed')
    EXECUTE FUNCTION release_meeting_student_seats();

-- +goose Down
ALTER TABLE meetings ADD CONSTRAINT meetings_closed_before_seat_change CHECK (state = 'closed');
ALTER TABLE meetings DROP CONSTRAINT meetings_closed_before_seat_change;

DROP TRIGGER release_meeting_student_seats ON meetings;
DROP FUNCTION release_meeting_student_seats();
DROP TABLE meeting_student_seats;
