package api_test

import (
	"encoding/json"
	"net/http"
	"testing"

	"ovc/backend/internal/domain"
)

const programLessonPath = "/lessons/20fa2d8c-dc44-49ac-96ba-633552989195"
const programSave = `{"title":"A private draft","body":"Practice","version":0}`

func foreignProgram(method string) denialCase { return foreignProgramRoute(method, false) }
func foreignProgramRoute(method string, homework bool) denialCase {
	return func(t *testing.T, h *authHarness) (response, response) {
		owner, _ := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
		other, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, secondTutorEmail)
		card := h.linkedCard(t, owner, 10, domain.RelationshipActive)
		h.shareStudentWith(t, other, domain.UserID{10})
		suffix, body := "/lessons", ""
		if method == http.MethodPut {
			suffix, body = programLessonPath, programSave
		}
		if method == http.MethodPost {
			suffix, body = programLessonPath+"/publication", `{"version":1}`
		}
		if homework {
			suffix = programLessonPath + "/homework"
			if method == http.MethodPut {
				body = `{"issue_id":"20fa2d8c-dc44-49ac-96ba-633552989195","version":1,"attached":true}`
			}
		}
		call := func(id string) response {
			return h.send(t, method, "/api/v1/programs/students/"+id+suffix, body, jsonCall(token))
		}
		return call(card), call(randomCardID)
	}
}

func TestTutorCreatesEditsAndReopensProgramDraft(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	card := h.linkedCard(t, tutor, 10, domain.RelationshipActive)
	group := h.newGroup(t, token, groupName, []string{card})
	_, stranger := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, secondTutorEmail)
	for _, target := range []string{"students/" + card, "groups/" + group.ID} {
		path := "/api/v1/programs/" + target
		write := func(body string) response {
			return h.send(t, http.MethodPut, path+programLessonPath, body, jsonCall(token))
		}
		if result := write(programSave); result.status != http.StatusNoContent {
			t.Fatalf("create: %d %s", result.status, result.body)
		}
		if result := write(programSave); result.status != http.StatusNoContent {
			t.Fatalf("repeat: %d %s", result.status, result.body)
		}
		if result := write(`{"title":"Edited","body":"New text","version":1}`); result.status != http.StatusNoContent {
			t.Fatalf("edit: %d %s", result.status, result.body)
		}
		if result := write(`{"title":"Old tab","body":"Lost update","version":1}`); result.status != http.StatusConflict {
			t.Fatalf("stale: %d", result.status)
		}
		read := h.send(t, http.MethodGet, path+"/lessons", "", jsonCall(token))
		var program struct {
			Lessons []struct {
				Title   string
				Body    string
				Version int64
			}
		}
		if err := json.Unmarshal([]byte(read.body), &program); err != nil {
			t.Fatal(err)
		}
		if read.status != http.StatusOK || len(program.Lessons) != 1 || program.Lessons[0].Title != "Edited" || program.Lessons[0].Version != 2 || program.Lessons[0].Body != "New text" {
			t.Fatalf("owner read: %d %s", read.status, read.body)
		}
		denied := h.send(t, http.MethodGet, path+"/lessons", "", jsonCall(stranger))
		if denied.status != http.StatusNotFound {
			t.Fatalf("foreign read: %d", denied.status)
		}
	}
}

func TestPublishedGroupProgramKeepsItsAudienceAndReleasedText(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	tutor, owner := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	student, reader := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 10, studentEmail)
	card := h.seedCard(t, tutor, 10, domain.RelationshipActive, &student)
	second, other := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 11, "second@example.org")
	otherCard := h.seedCard(t, tutor, 11, domain.RelationshipActive, &second)
	group := h.newGroup(t, owner, groupName, []string{card})
	path := "/api/v1/programs/groups/" + group.ID + programLessonPath
	write := func(method, path, body string, status int) {
		t.Helper()
		res := h.send(t, method, path, body, jsonCall(owner))
		if res.status != status {
			t.Fatalf("write: %d %s", res.status, res.body)
		}
	}
	read := func(token, id, title string) {
		t.Helper()
		res := h.send(t, http.MethodGet, "/api/v1/my/program?relationship_id="+id, "", jsonCall(token))
		var view struct{ Lessons []struct{ Title string } }
		if err := json.Unmarshal([]byte(res.body), &view); err != nil {
			t.Fatal(err)
		}
		if res.status != http.StatusOK || (title == "" && len(view.Lessons) != 0) || (title != "" && (len(view.Lessons) != 1 || view.Lessons[0].Title != title)) {
			t.Fatalf("student read: %d %s", res.status, res.body)
		}
	}
	patch := func(key, id string) {
		t.Helper()
		res := h.groupCall(t, owner, http.MethodPatch, group.ID, "", `{"`+key+`":`+idList([]string{id})+`}`)
		if res.status != http.StatusOK {
			t.Fatalf("membership: %d %s", res.status, res.body)
		}
	}
	catalog := func(token string, count int) {
		t.Helper()
		res := h.send(t, http.MethodGet, "/api/v1/my/programs", "", jsonCall(token))
		var list struct {
			Programs []struct {
				RelationshipID string `json:"relationship_id"`
			}
		}
		if err := json.Unmarshal([]byte(res.body), &list); err != nil {
			t.Fatal(err)
		}
		if res.status != http.StatusOK || len(list.Programs) != count || (count == 1 && list.Programs[0].RelationshipID != card) {
			t.Fatalf("program catalog: %d %s", res.status, res.body)
		}
	}
	write(http.MethodPut, path, programSave, http.StatusNoContent)
	read(reader, card, "")
	catalog(reader, 0)
	write(http.MethodPost, path+"/publication", `{"version":1}`, http.StatusNoContent)
	read(reader, card, "A private draft")
	catalog(reader, 1)
	read(other, card, "")
	write(http.MethodPut, path, `{"title":"Next version","body":"","version":1}`, http.StatusNoContent)
	read(reader, card, "A private draft")
	patch("add", otherCard)
	write(http.MethodPost, path+"/publication", `{"version":1}`, http.StatusConflict)
	write(http.MethodPost, path+"/publication", `{"version":2}`, http.StatusNoContent)
	read(reader, card, "Next version")
	read(other, otherCard, "")
	catalog(other, 0)
	patch("remove", card)
	read(reader, card, "")
	catalog(reader, 0)
	patch("add", card)
	read(reader, card, "")
	catalog(reader, 0)
	grant := `{"group_id":"` + group.ID + `","relationship_id":"` + card + `","lesson_id":"20fa2d8c-dc44-49ac-96ba-633552989195","published_version":2}`
	write(http.MethodPost, "/api/v1/program-group-readers", grant, http.StatusNoContent)
	read(reader, card, "Next version")
	catalog(reader, 1)
}
