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
	upload := h.libraryUpload(t, token, domain.ContextLibrary, "worksheet.pdf", pdfFile(64))
	h.mustAnswer(t, upload, http.StatusCreated)
	item := h.createMaterial(t, token, uploadedID(t, upload), "Worksheet", nil)
	base := "/api/v1/programs/students/" + card
	path := base + programLessonPath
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
	visible := func(want bool) {
		t.Helper()
		result := h.send(t, http.MethodGet, list, "", jsonCall(reader))
		h.mustAnswer(t, result, http.StatusOK)
		if strings.Contains(result.body, id) != want {
			t.Fatalf("unexpected material list %s", result.body)
		}
		headers := jsonCall(reader)
		headers["Range"] = "bytes=0-3"
		result = h.send(t, http.MethodGet, list+"/"+id, "", headers)
		if want {
			h.mustAnswer(t, result, http.StatusPartialContent)
			if result.body != "%PDF" {
				t.Fatal("wrong original bytes")
			}
		} else {
			h.mustAnswer(t, result, http.StatusNotFound)
			h.mustAnswer(t, h.send(t, http.MethodGet, list+"/"+id+"?page=1", "", jsonCall(reader)), http.StatusNotFound)
		}
	}
	set(1, true)
	visible(false)
	publish(2)
	visible(true)
	set(2, false)
	visible(true)
	publish(3)
	visible(false)
}

func TestPublishedProgramMaterialRequiresTheLessonReaderGrant(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	tutor, owner := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	student, reader := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 10, studentEmail)
	other, outsider := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 11, secondStudentEmail)
	card := h.seedCard(t, tutor, 10, domain.RelationshipActive, &student)
	h.seedCard(t, tutor, 11, domain.RelationshipActive, &other)
	path, list, id := materialFixture(t, h, owner, card)
	body := fmt.Sprintf(`{"material_id":"%s","version":1,"attached":true}`, id)
	h.mustAnswer(t, h.send(t, http.MethodPut, path+"/materials", body, jsonCall(owner)), http.StatusNoContent)
	h.mustAnswer(t, h.send(t, http.MethodPost, path+"/publication", `{"version":2}`, jsonCall(owner)), http.StatusNoContent)
	content := list + "/" + id
	allowed := jsonCall(reader)
	allowed["Range"] = "bytes=0-3"
	denied := jsonCall(outsider)
	denied["Range"] = "bytes=0-3"

	original := h.send(t, http.MethodGet, content, "", allowed)
	listed := h.send(t, http.MethodGet, list, "", jsonCall(outsider))
	chunk := h.send(t, http.MethodGet, content, "", denied)
	preview := h.send(t, http.MethodGet, content+"?page=1", "", jsonCall(outsider))

	h.mustAnswer(t, original, http.StatusPartialContent)
	if original.body != "%PDF" {
		t.Fatal("the lesson reader did not receive the published original")
	}
	h.mustAnswer(t, listed, http.StatusOK)
	items := decodeLibrary[struct {
		Items []libraryItemBody `json:"items"`
	}](t, listed).Items
	if len(items) != 0 {
		t.Fatal("another student of the same tutor could list the lesson materials")
	}
	h.mustAnswer(t, chunk, http.StatusNotFound)
	h.mustAnswer(t, preview, http.StatusNotFound)
}

func TestProgramMaterialRangesSelectTheLastOfFiftyPublishedMaterials(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	tutor, owner := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	student, reader := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 10, studentEmail)
	card := h.seedCard(t, tutor, 10, domain.RelationshipActive, &student)
	path, list, first := materialFixture(t, h, owner, card)
	var ids [50]string
	ids[0] = first
	const suffix = "0123456789"
	base := pdfFile(64)
	for i := range ids {
		if i > 0 {
			data := base
			if i == len(ids)-1 {
				data = append(bytes.Clone(base), suffix...)
			}
			upload := h.libraryUpload(t, owner, domain.ContextLibrary, fmt.Sprintf("sheet-%d.pdf", i), data)
			h.mustAnswer(t, upload, http.StatusCreated)
			ids[i] = h.createMaterial(t, owner, uploadedID(t, upload), fmt.Sprintf("Sheet %d", i), nil).ID
		}
		body := fmt.Sprintf(`{"material_id":"%s","version":%d,"attached":true}`, ids[i], i+1)
		h.mustAnswer(t, h.send(t, http.MethodPut, path+"/materials", body, jsonCall(owner)), http.StatusNoContent)
	}
	h.mustAnswer(t, h.send(t, http.MethodPost, path+"/publication", `{"version":51}`, jsonCall(owner)), http.StatusNoContent)

	listed := h.send(t, http.MethodGet, list, "", jsonCall(reader))
	var chunks [len(suffix)]response
	for i := range chunks {
		headers := jsonCall(reader)
		offset := len(base) + i
		headers["Range"] = fmt.Sprintf("bytes=%d-%d", offset, offset)
		chunks[i] = h.send(t, http.MethodGet, list+"/"+ids[len(ids)-1], "", headers)
	}
	headers := jsonCall(reader)
	headers["Range"] = "bytes=0-3"
	absent := h.send(t, http.MethodGet, list+"/"+randomCardID, "", headers)

	h.mustAnswer(t, listed, http.StatusOK)
	items := decodeLibrary[struct {
		Items []libraryItemBody `json:"items"`
	}](t, listed).Items
	if len(items) != len(ids) {
		t.Fatalf("got %d published materials, want %d", len(items), len(ids))
	}
	for i, item := range items {
		if item.ID != ids[i] {
			t.Fatalf("unexpected material at position %d", i)
		}
	}
	for i, chunk := range chunks {
		h.mustAnswer(t, chunk, http.StatusPartialContent)
		offset := len(base) + i
		want := fmt.Sprintf("bytes %d-%d/%d", offset, offset, len(base)+len(suffix))
		if got := chunk.headers.Get("Content-Range"); got != want {
			t.Fatalf("Content-Range = %q, want %q", got, want)
		}
		if chunk.body != suffix[i:i+1] {
			t.Fatalf("wrong byte at offset %d", offset)
		}
	}
	h.mustAnswer(t, absent, http.StatusNotFound)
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
