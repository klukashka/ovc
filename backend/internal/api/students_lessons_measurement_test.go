//go:build students_lessons_measurement

package api_test

import (
	"fmt"
	"os"
	"regexp"
	"strings"
	"testing"
)

const (
	measuredCards             = 100
	measuredFirstCard         = 100
	measuredGroups            = 5
	measuredOwnLessonsPerCard = 150
	measuredLessonsPerGroup   = 50
	measuredFutureLessons     = 5
	measuredPageSize          = 50
	seedOwnHistory            = `INSERT INTO lessons (id, tutor_id, relationship_id, title, starts_at, duration_minutes, status, timezone, live_at, ended_at, created_at, updated_at)
SELECT gen_random_uuid(), $1::uuid, cards.id, 'Measured history', $2::timestamptz - make_interval(days => series.day), 60, 'ended', 'Europe/Moscow',
    $2::timestamptz - make_interval(days => series.day), $2::timestamptz - make_interval(days => series.day) + interval '60 minutes', $2::timestamptz, $2::timestamptz
FROM relationships AS cards, generate_series(1, $3::int) AS series(day)
WHERE cards.tutor_id = $1::uuid AND cards.state = 'active'`
	seedGroupHistory = `WITH history AS (
    INSERT INTO lessons (id, tutor_id, group_id, title, starts_at, duration_minutes, status, timezone, live_at, ended_at, created_at, updated_at)
    SELECT gen_random_uuid(), $1::uuid, groups.id, 'Measured group history', $2::timestamptz - make_interval(days => series.day, mins => 30), 60, 'ended',
        'Europe/Moscow', $2::timestamptz - make_interval(days => series.day, mins => 30),
        $2::timestamptz - make_interval(days => series.day, mins => 30) + interval '60 minutes', $2::timestamptz, $2::timestamptz
    FROM groups, generate_series(1, $3::int) AS series(day)
    WHERE groups.tutor_id = $1::uuid
    RETURNING id, group_id, starts_at
)
INSERT INTO lesson_roster (lesson_id, student_id, lesson_starts_at, added_at)
SELECT history.id, cards.student_id, history.starts_at, history.starts_at
FROM history
JOIN group_members ON group_members.group_id = history.group_id
JOIN relationships AS cards ON cards.id = group_members.relationship_id`
	seedFutureLessons = `INSERT INTO lessons (id, tutor_id, relationship_id, title, starts_at, duration_minutes, status, timezone, created_at, updated_at)
SELECT gen_random_uuid(), $1::uuid, cards.id, 'Measured future', $2::timestamptz + make_interval(days => series.week * 7), 60, 'scheduled', 'Europe/Moscow',
    $2::timestamptz, $2::timestamptz
FROM relationships AS cards, generate_series(1, $3::int) AS series(week)
WHERE cards.tutor_id = $1::uuid AND cards.state = 'active'`
	seedLiveOwnLesson = `INSERT INTO lessons (id, tutor_id, relationship_id, title, starts_at, duration_minutes, status, timezone, live_at, created_at, updated_at)
VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 'Measured live', $3::timestamptz - interval '10 minutes', 60, 'live', 'Europe/Moscow',
    $3::timestamptz - interval '10 minutes', $3::timestamptz, $3::timestamptz)`
	seedLiveGroupLesson = `WITH live AS (
    INSERT INTO lessons (id, tutor_id, group_id, title, starts_at, duration_minutes, status, timezone, live_at, created_at, updated_at)
    VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 'Measured live group', $3::timestamptz - interval '5 minutes', 60, 'live', 'Europe/Moscow',
        $3::timestamptz - interval '5 minutes', $3::timestamptz, $3::timestamptz)
    RETURNING id, group_id, starts_at
)
INSERT INTO lesson_roster (lesson_id, student_id, lesson_starts_at, added_at)
SELECT live.id, cards.student_id, live.starts_at, live.starts_at
FROM live
JOIN group_members ON group_members.group_id = live.group_id
JOIN relationships AS cards ON cards.id = group_members.relationship_id`
)

var measuredParameter = regexp.MustCompile(`sqlc\.n?arg\((\w+)\)|@(\w+)`)

func measuredStatement(t *testing.T, file string, name string) (string, []string) {
	t.Helper()
	text, err := os.ReadFile("../../queries/" + file)
	if err != nil {
		t.Fatal(err)
	}
	header := "-- name: " + name + " "
	source := string(text)
	start := strings.Index(source, header)
	if start < 0 {
		t.Fatalf("the statement %s is missing", name)
	}
	body := source[start:]
	body = body[strings.Index(body, "\n")+1:]
	if end := strings.Index(body, "-- name:"); end >= 0 {
		body = body[:end]
	}
	var order []string
	positions := map[string]int{}
	statement := measuredParameter.ReplaceAllStringFunc(body, func(match string) string {
		parts := measuredParameter.FindStringSubmatch(match)
		parameter := parts[1] + parts[2]
		position, found := positions[parameter]
		if !found {
			order = append(order, parameter)
			position = len(order)
			positions[parameter] = position
		}
		return fmt.Sprintf("$%d", position)
	})
	return strings.TrimSuffix(strings.TrimSpace(statement), ";"), order
}

func explainMeasured(t *testing.T, h *authHarness, label string, statement string, order []string, values map[string]any) {
	t.Helper()
	arguments := make([]any, 0, len(order))
	for _, parameter := range order {
		value, found := values[parameter]
		if !found {
			t.Fatalf("no value for the parameter %s of %s", parameter, label)
		}
		arguments = append(arguments, value)
	}
	rows, err := h.database.Pool.Query(t.Context(), "EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) "+statement, arguments...)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var line string
		if err := rows.Scan(&line); err != nil {
			t.Fatal(err)
		}
		t.Logf("event=measurement.students_lessons_plan statement=%s line=%s", label, line)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
}

func (h *authHarness) seedMeasuredLessons(t *testing.T, tutor string, statement string, arguments ...any) int64 {
	t.Helper()
	tag, err := h.database.Pool.Exec(t.Context(), statement, append([]any{tutor, authStart}, arguments...)...)
	if err != nil {
		t.Fatal(err)
	}
	return tag.RowsAffected()
}

func TestStudentsLessonsMeasurement(t *testing.T) {
	h := newAuthHarness(t)
	parties := h.sharedStudent(t)
	owner := h.userID(t, tutorEmail)
	cards := h.activeCards(t, owner, measuredFirstCard, measuredCards)
	groupSize := measuredCards / measuredGroups
	groups := make([]string, 0, measuredGroups)
	for index := range measuredGroups {
		members := cards[index*groupSize : (index+1)*groupSize]
		groups = append(groups, h.newGroup(t, parties.ownerToken, fmt.Sprintf("Measured group %d", index+1), members).ID)
	}
	tutor := owner.String()
	own := h.seedMeasuredLessons(t, tutor, seedOwnHistory, measuredOwnLessonsPerCard)
	roster := h.seedMeasuredLessons(t, tutor, seedGroupHistory, measuredLessonsPerGroup)
	future := h.seedMeasuredLessons(t, tutor, seedFutureLessons, measuredFutureLessons)
	if _, err := h.database.Pool.Exec(t.Context(), seedLiveOwnLesson, tutor, cards[0], authStart); err != nil {
		t.Fatal(err)
	}
	if _, err := h.database.Pool.Exec(t.Context(), seedLiveGroupLesson, tutor, groups[1], authStart); err != nil {
		t.Fatal(err)
	}
	if _, err := h.database.Pool.Exec(t.Context(), "ANALYZE lessons, lesson_roster, group_members, relationships"); err != nil {
		t.Fatal(err)
	}
	var lessons, rosterRows int64
	if err := h.database.Pool.QueryRow(t.Context(), "SELECT (SELECT count(*) FROM lessons), (SELECT count(*) FROM lesson_roster)").Scan(&lessons, &rosterRows); err != nil {
		t.Fatal(err)
	}
	page := cards[:measuredPageSize]
	current, currentOrder := measuredStatement(t, "lessons.sql", "ListCardsCurrentLesson")
	list, listOrder := measuredStatement(t, "relationships.sql", "ListTutorRelationships")

	t.Logf("event=measurement.students_lessons_setup cards=%d groups=%d own_history=%d roster_rows_seeded=%d future=%d lessons=%d roster_rows=%d page=%d",
		len(cards)+1, len(groups), own, roster, future, lessons, rosterRows, len(page))
	explainMeasured(t, h, "current_lesson_page", current, currentOrder, map[string]any{
		"tutor_id": tutor, "ids": page, "now": authStart,
	})
	explainMeasured(t, h, "no_lesson_list", list, listOrder, map[string]any{
		"tutor_id": tutor, "states": []string{"active", "provisional"}, "group_id": nil, "pattern": nil, "open_work": false,
		"no_lesson": true, "after_created_at": nil, "after_id": nil, "row_limit": int32(measuredPageSize + 1),
	})
}
