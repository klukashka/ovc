package api_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/tutoring"
)

const materialListRoute = "/api/v1/program-materials/{program}/{lesson}"
const materialSetRoute = "/api/v1/programs/{scope}/{id}/lessons/{lesson_id}/materials"

func materialFixture(t *testing.T, h *authHarness, token string, card string) (string, string, string) {
	t.Helper()
	return materialLessonFixture(t, h, token, card, programLessonPath)
}

func materialLessonFixture(t *testing.T, h *authHarness, token, card, lessonPath string) (string, string, string) {
	t.Helper()
	upload := h.libraryUpload(t, token, domain.ContextLibrary, "worksheet.pdf", pdfFile(64))
	h.mustAnswer(t, upload, http.StatusCreated)
	item := h.createMaterial(t, token, uploadedID(t, upload), "Worksheet", nil)
	base := "/api/v1/programs/students/" + card
	path := base + lessonPath
	h.mustAnswer(t, h.send(t, http.MethodPut, path, programSave, jsonCall(token)), http.StatusNoContent)
	drafts := decodeLibrary[struct {
		Lessons []struct {
			ProgramID string `json:"program_id"`
			ID        string `json:"id"`
		}
	}](t, h.send(t, http.MethodGet, base+"/lessons", "", jsonCall(token)))
	lesson := drafts.Lessons[0]
	return path, "/api/v1/program-materials/" + lesson.ProgramID + "/" + lesson.ID, item.ID
}

func foreignProgramMaterial(method string, content bool) denialCase {
	return func(t *testing.T, h *authHarness) (response, response) {
		owner, ownerToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
		other, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, secondTutorEmail)
		card := h.linkedCard(t, owner, 10, domain.RelationshipActive)
		h.shareStudentWith(t, other, domain.UserID{10})
		path := "/api/v1/programs/students/" + card + programLessonPath
		h.mustAnswer(t, h.send(t, http.MethodPut, path, programSave, jsonCall(ownerToken)), http.StatusNoContent)
		drafts := decodeLibrary[struct {
			Lessons []struct {
				ProgramID string `json:"program_id"`
				ID        string `json:"id"`
			}
		}](t, h.send(t, http.MethodGet, "/api/v1/programs/students/"+card+"/lessons", "", jsonCall(ownerToken)))
		lesson := drafts.Lessons[0]
		real, random := "/api/v1/program-materials/"+lesson.ProgramID+"/"+lesson.ID, "/api/v1/program-materials/"+randomCardID+"/"+lesson.ID
		body := ""
		if method == http.MethodPut {
			real, random = path+"/materials", "/api/v1/programs/students/"+randomCardID+programLessonPath+"/materials"
			body = fmt.Sprintf(`{"material_id":"%s","version":1,"attached":true}`, randomCardID)
		} else if content {
			real += "/" + randomCardID
			random += "/" + randomCardID
		}
		return h.send(t, method, real, body, jsonCall(token)), h.send(t, method, random, body, jsonCall(token))
	}
}

func TestProgramMaterialsRequireExplicitPublicationForStudentReads(t *testing.T) {
	for _, tc := range []struct {
		name             string
		publishedVersion int
		detached         bool
		listStatus       int
		visible          bool
	}{
		{"private draft", 0, false, http.StatusNotFound, false},
		{"published material", 2, false, http.StatusOK, true},
		{"detached in draft", 2, true, http.StatusOK, true},
		{"published removal", 3, true, http.StatusOK, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			h := newUploadHarness(t)
			tutor, owner := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
			student, reader := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 10, studentEmail)
			card := h.seedCard(t, tutor, 10, domain.RelationshipActive, &student)
			path, list, id := materialFixture(t, h, owner, card)
			set := func(version int, attached bool) {
				t.Helper()
				body := fmt.Sprintf(`{"material_id":"%s","version":%d,"attached":%t}`, id, version, attached)
				h.mustAnswer(t, h.send(t, http.MethodPut, path+"/materials", body, jsonCall(owner)), http.StatusNoContent)
			}
			publish := func(version int) {
				t.Helper()
				h.mustAnswer(t, h.send(t, http.MethodPost, path+"/publication", fmt.Sprintf(`{"version":%d}`, version), jsonCall(owner)), http.StatusNoContent)
			}
			set(1, true)
			if tc.publishedVersion >= 2 {
				publish(2)
			}
			if tc.detached {
				set(2, false)
			}
			if tc.publishedVersion == 3 {
				publish(3)
			}
			headers := jsonCall(reader)
			headers["Range"] = "bytes=0-3"

			result := h.send(t, http.MethodGet, list, "", jsonCall(reader))
			original := h.send(t, http.MethodGet, list+"/"+id, "", headers)
			var preview response
			if !tc.visible {
				preview = h.send(t, http.MethodGet, list+"/"+id+"?page=1", "", jsonCall(reader))
			}

			h.mustAnswer(t, result, tc.listStatus)
			if strings.Contains(result.body, id) != tc.visible {
				t.Fatalf("unexpected material list %s", result.body)
			}
			if tc.visible {
				h.mustAnswer(t, original, http.StatusPartialContent)
				if original.body != "%PDF" {
					t.Fatal("wrong original bytes")
				}
			} else {
				h.mustAnswer(t, original, http.StatusNotFound)
				h.mustAnswer(t, preview, http.StatusNotFound)
			}
		})
	}
}

func TestProgramMaterialRejectsRangeOutsideOriginal(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	tutor, owner := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	card := h.linkedCard(t, tutor, 10, domain.RelationshipActive)
	path, list, id := materialFixture(t, h, owner, card)
	body := fmt.Sprintf(`{"material_id":"%s","version":1,"attached":true}`, id)
	h.mustAnswer(t, h.send(t, http.MethodPut, path+"/materials", body, jsonCall(owner)), http.StatusNoContent)
	headers := jsonCall(owner)
	headers["Range"] = "bytes=999999-"

	result := h.send(t, http.MethodGet, list+"/"+id, "", headers)

	h.mustAnswer(t, result, http.StatusRequestedRangeNotSatisfiable)
}

func TestProgramExportsUseReaderRevisionAndOriginal(t *testing.T) {
	for _, role := range []domain.Role{domain.RoleStudent, domain.RoleTutor} {
		t.Run(string(role), func(t *testing.T) {
			t.Parallel()
			h := newUploadHarness(t)
			world := h.exportWorld(t)
			path, _, id := materialFixture(t, h, world.tutor.token, world.firstCard.ID)
			body := fmt.Sprintf(`{"material_id":"%s","version":1,"attached":true}`, id)
			h.mustAnswer(t, h.send(t, http.MethodPut, path+"/materials", body, jsonCall(world.tutor.token)), http.StatusNoContent)
			h.mustAnswer(t, h.send(t, http.MethodPost, path+"/publication", `{"version":2}`, jsonCall(world.tutor.token)), http.StatusNoContent)
			h.mustAnswer(t, h.send(t, http.MethodPut, path, `{"title":"Revised title","body":"Private replacement","version":2}`, jsonCall(world.tutor.token)), http.StatusNoContent)
			owner := world.first
			title := "A private draft"
			if role == domain.RoleTutor {
				owner = world.tutor
				title = "Revised title"
			}

			_, archive := h.studentArchiveOf(t, owner)

			var data struct {
				Lessons []schemas.StudentExportProgramLesson `json:"program_lessons"`
			}
			if err := json.Unmarshal(archive.entries["data.json"], &data); err != nil {
				t.Fatal(err)
			}
			if len(data.Lessons) != 1 || data.Lessons[0].Title != title || len(data.Lessons[0].Materials) != 1 {
				t.Fatalf("wrong lesson revision in %s export", role)
			}
			rows := archive.rows("Program lessons")
			if len(rows) == 0 {
				rows = archive.rows("Уроки программ")
			}
			if len(rows) != 1 || len(rows[0]) < 2 || rows[0][0] != data.Lessons[0].Program || rows[0][1] != data.Lessons[0].ID {
				t.Fatal("wrong workbook program or lesson identifier")
			}
			material := data.Lessons[0].Materials[0]
			if material.ID != id || material.Path == nil || !bytes.Equal(archive.entries[*material.Path], pdfFile(64)) {
				t.Fatal("missing original program material")
			}
		})
	}
}

func TestProgramPurgeBatchesSharedMaterialBeforeDeletingLibraryRows(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	tutor, owner := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	first := h.linkedCard(t, tutor, 10, domain.RelationshipActive)
	second := h.linkedCard(t, tutor, 11, domain.RelationshipActive)
	path, _, id := materialFixture(t, h, owner, first)
	other := "/api/v1/programs/students/" + second + programLessonPath
	h.mustAnswer(t, h.send(t, http.MethodPut, other, programSave, jsonCall(owner)), http.StatusNoContent)
	for _, lesson := range []string{path, other} {
		h.mustAnswer(t, h.send(t, http.MethodPut, lesson+"/materials", fmt.Sprintf(`{"material_id":"%s","version":1,"attached":true}`, id), jsonCall(owner)), http.StatusNoContent)
	}
	service := tutoring.New(tutoring.Dependencies{PurgeBatchRows: 1})
	now := h.now(t)

	err := h.store.WithTx(t.Context(), func(repos repositories.Repositories) error {
		_, err := service.PurgeTutorBatch(t.Context(), repos, tutor, now)
		return err
	})

	if err != nil {
		t.Fatal(err)
	}
	if rows := h.countRows(t, "SELECT count(*) FROM program_materials WHERE material_id=$1::uuid", id); rows != 1 {
		t.Fatalf("one batch left %d references, want 1", rows)
	}
}

func TestProgramMaterialListForEmptyDraft(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	card := h.linkedCard(t, tutor, 10, domain.RelationshipActive)
	_, list, _ := materialFixture(t, h, token, card)

	result := h.send(t, http.MethodGet, list, "", jsonCall(token))

	h.mustAnswer(t, result, http.StatusOK)
	items := decodeLibrary[struct {
		Items []json.RawMessage `json:"items"`
	}](t, result).Items
	if items == nil || len(items) != 0 {
		t.Fatalf("expected empty array: %s", result.body)
	}
}

func TestProgramMaterialScopeChecksEachIdentifier(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	other, foreignToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, secondTutorEmail)
	card := h.linkedCard(t, tutor, 10, domain.RelationshipActive)
	foreignCard := h.linkedCard(t, other, 11, domain.RelationshipActive)
	path, list, id := materialFixture(t, h, token, card)
	const foreignID = "acccf304-160f-4ce4-82db-00ad2bc9a2fb"
	_, foreignList, foreignMaterial := materialLessonFixture(t, h, foreignToken, foreignCard, "/lessons/"+foreignID)
	lesson := strings.TrimPrefix(programLessonPath, "/lessons/")
	put := path + "/materials"
	ownList := strings.TrimSuffix(list, lesson)
	body := func(material string) string {
		return fmt.Sprintf(`{"material_id":"%s","version":1,"attached":true}`, material)
	}
	for _, tc := range []struct{ name, method, real, missing, realBody, missingBody string }{
		{"program", http.MethodGet, strings.TrimSuffix(foreignList, foreignID) + lesson, "/api/v1/program-materials/" + randomCardID + "/" + lesson, "", ""},
		{"list lesson", http.MethodGet, ownList + foreignID, ownList + randomCardID, "", ""},
		{"target", http.MethodPut, strings.Replace(put, card, foreignCard, 1), strings.Replace(put, card, randomCardID, 1), body(id), body(id)},
		{"draft lesson", http.MethodPut, strings.Replace(put, lesson, foreignID, 1), strings.Replace(put, lesson, randomCardID, 1), body(id), body(id)},
		{"material", http.MethodPut, put, put, body(foreignMaterial), body(randomCardID)},
		{"file", http.MethodGet, list + "/" + foreignMaterial, list + "/" + randomCardID, "", ""},
		{"missing draft link", http.MethodPut, put, put, strings.Replace(body(id), "true", "false", 1), strings.Replace(body(randomCardID), "true", "false", 1)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			headers := jsonCall(token)

			real := h.send(t, tc.method, tc.real, tc.realBody, headers)
			missing := h.send(t, tc.method, tc.missing, tc.missingBody, headers)

			h.mustAnswer(t, real, http.StatusNotFound)
			h.mustAnswer(t, missing, http.StatusNotFound)
			if refusal(t, real) != refusal(t, missing) || refusalOf(t, real).code != "not_found" {
				t.Fatal("different or unexpected refusal")
			}
			if h.countRows(t, "SELECT version FROM program_lessons WHERE id=$1::uuid", lesson) != 1 {
				t.Fatal("refusal changed draft version")
			}
		})
	}
}

func TestProgramMaterialRefusalsRespectVersionOrder(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	card := h.linkedCard(t, tutor, 10, domain.RelationshipActive)
	path, _, id := materialFixture(t, h, token, card)
	put := path + "/materials"
	attach := fmt.Sprintf(`{"material_id":"%s","version":1,"attached":true}`, id)
	h.mustAnswer(t, h.send(t, http.MethodPut, put, attach, jsonCall(token)), http.StatusNoContent)
	for _, tc := range []struct {
		name, material string
		version        int
		status         int
		code           string
	}{
		{"missing before stale", randomCardID, 1, http.StatusNotFound, "not_found"},
		{"stale before duplicate", id, 1, http.StatusConflict, "conflict"},
		{"duplicate", id, 2, http.StatusUnprocessableEntity, "validation_failed"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			body := fmt.Sprintf(`{"material_id":"%s","version":%d,"attached":true}`, tc.material, tc.version)

			result := h.send(t, http.MethodPut, put, body, jsonCall(token))

			h.mustAnswer(t, result, tc.status)
			if refusalOf(t, result).code != tc.code {
				t.Fatalf("unexpected refusal %s", result.body)
			}
			if tc.status == http.StatusUnprocessableEntity {
				if field, code := fieldOf(t, result); field != "body.material_id" || code != "not_allowed" {
					t.Fatalf("unexpected field refusal %s", result.body)
				}
			}
			if h.countRows(t, "SELECT version FROM program_lessons WHERE id=$1::uuid", strings.TrimPrefix(programLessonPath, "/lessons/")) != 2 {
				t.Fatal("refusal changed draft version")
			}
		})
	}
}
