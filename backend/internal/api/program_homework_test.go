package api_test

import (
	"fmt"
	"net/http"
	"ovc/backend/internal/domain"
	"strings"
	"testing"
)

func TestProgramHomeworkRequiresTheEntireIssuingAudience(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.issueParties(t)
	token := p.tutorToken
	student, reader := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 10, studentEmail)
	card := h.seedCard(t, p.tutor, 10, domain.RelationshipActive, &student)
	second := h.linkedCard(t, p.tutor, 11, domain.RelationshipActive)
	group := h.newGroup(t, token, groupName, []string{card})
	base := "/api/v1/programs/groups/" + group.ID
	path := base + programLessonPath
	h.mustAnswer(t, h.send(t, http.MethodPut, path, programSave, jsonCall(token)), http.StatusNoContent)
	send := func(id string, status int) {
		t.Helper()
		h.mustAnswer(t, h.send(t, http.MethodPut, path+"/homework", fmt.Sprintf(`{"issue_id":"%s","version":1,"attached":true}`, id), jsonCall(token)), status)
	}
	member := func(action string) {
		t.Helper()
		h.mustAnswer(t, h.groupCall(t, token, http.MethodPatch, group.ID, "", `{"`+action+`":`+idList([]string{second})+`}`), http.StatusOK)
	}
	body := issueJSON(p.template.ID, toGroup(group.ID))
	small := h.issued(t, token, body)
	member("add")
	send(small.ID, http.StatusConflict)
	large := h.issued(t, token, body)
	member("remove")
	send(large.ID, http.StatusConflict)
	individual := h.issued(t, token, issueJSON(p.template.ID, toCard(card)))
	send(individual.ID, http.StatusConflict)
	send(small.ID, http.StatusNoContent)
	drafts := decodeLibrary[struct {
		Lessons []struct {
			ProgramID string `json:"program_id"`
		}
	}](t, h.send(t, http.MethodGet, base+"/lessons", "", jsonCall(token)))
	program := drafts.Lessons[0].ProgramID
	read := func(want int) {
		t.Helper()
		res := h.send(t, http.MethodGet, "/api/v1/my/program-homework?program="+program, "", jsonCall(reader))
		h.mustAnswer(t, res, http.StatusOK)
		items := decodeLibrary[struct {
			Items []struct {
				SubmissionID string `json:"submission_id"`
			}
		}](t, res)
		if len(items.Items) != want {
			t.Fatalf("got %d published links, want %d", len(items.Items), want)
		}
		if want > 0 {
			res = h.send(t, http.MethodGet, "/api/v1/my/program-homework?submission="+items.Items[0].SubmissionID, "", jsonCall(reader))
			h.mustAnswer(t, res, http.StatusOK)
			if !strings.Contains(res.body, program) {
				t.Fatal("missing lesson backlink")
			}
		}
	}
	read(0)
	publish := func(status int) {
		t.Helper()
		h.mustAnswer(t, h.send(t, http.MethodPost, path+"/publication", `{"version":2}`, jsonCall(token)), status)
	}
	member("add")
	publish(http.StatusConflict)
	read(0)
	member("remove")
	publish(http.StatusNoContent)
	read(1)
	member("add")
	grant := fmt.Sprintf(`{"group_id":"%s","relationship_id":"%s","lesson_id":"%s","published_version":2}`, group.ID, second, strings.TrimPrefix(programLessonPath, "/lessons/"))
	h.mustAnswer(t, h.send(t, http.MethodPost, "/api/v1/program-group-readers", grant, jsonCall(token)), http.StatusConflict)
	link := fmt.Sprintf(`,"program":{"program_id":"%s","lesson_id":"%s","version":2}}`, program, strings.TrimPrefix(programLessonPath, "/lessons/"))
	attachedBody := strings.TrimSuffix(body, "}") + link
	h.mustAnswer(t, h.issueAnswer(t, token, "program-issue", attachedBody), http.StatusConflict)
	member("remove")
	first := h.issueAnswer(t, token, "program-issue", attachedBody)
	h.mustAnswer(t, first, http.StatusCreated)
	repeated := h.issueAnswer(t, token, "program-issue", attachedBody)
	h.mustAnswer(t, repeated, http.StatusCreated)
	if decodeLibrary[issueItemBody](t, first).ID != decodeLibrary[issueItemBody](t, repeated).ID {
		t.Fatal("issue was delivered twice")
	}
	read(1)
	h.mustAnswer(t, h.send(t, http.MethodPost, path+"/publication", `{"version":3}`, jsonCall(token)), http.StatusNoContent)
	read(2)
}
