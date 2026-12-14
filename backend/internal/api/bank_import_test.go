package api_test

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"image"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/adapters/storage"
	"ovc/backend/internal/admin"
	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/services/bankimport"
	"ovc/backend/internal/services/files"
)

const (
	bankOperatorUID      = "1001"
	bankCommandDeadline  = time.Minute
	bankOperatorName     = "operator"
	bankImportFileName   = "tasks.jsonl"
	bankSourceName       = "Synthetic collection"
	bankImportedTasks    = "SELECT count(id) FROM shared_tasks WHERE source_key = $1"
	bankStagedPictures   = "SELECT count(id) FROM bank_import_pictures WHERE state = $1"
	bankTaskState        = "SELECT state FROM shared_tasks WHERE source_key = $1"
	bankTaskPrompt       = "SELECT blocks -> 0 ->> 'prompt' FROM shared_tasks WHERE source_key = $1"
	bankIntentCleanups   = "SELECT count(id) FROM outbox WHERE idempotency_key = $1"
	bankImportPictureIDs = `SELECT bank_import_pictures.id::text FROM bank_import_pictures JOIN shared_tasks ON shared_tasks.id = shared_task_id
WHERE shared_tasks.source_key = $1 ORDER BY position`
)

type bankCommandResult struct {
	code   int
	stdout string
	stderr string
}

type bankPictureJSON struct {
	Picture string `json:"picture"`
}

type bankImportBlockJSON struct {
	Resources         []string              `json:"resources,omitempty"`
	AcceptedAnswers   *[]string             `json:"accepted_answers,omitempty"`
	ComparisonProfile *string               `json:"comparison_profile,omitempty"`
	AllowedKinds      *[]string             `json:"allowed_kinds,omitempty"`
	AllowedExtensions *[]string             `json:"allowed_extensions,omitempty"`
	MaxFiles          *int32                `json:"max_files,omitempty"`
	AllowTextAnswer   *bool                 `json:"allow_text_answer,omitempty"`
	ID                string                `json:"id"`
	Type              string                `json:"type"`
	Text              *string               `json:"text,omitempty"`
	MaterialID        *string               `json:"material_id,omitempty"`
	Prompt            *string               `json:"prompt,omitempty"`
	ImageIDs          *[]bankPictureJSON    `json:"image_ids,omitempty"`
	Options           *[]templateOptionJSON `json:"options,omitempty"`
	Points            *int32                `json:"points,omitempty"`
}

type bankImportLineJSON struct {
	SourceKey  string                `json:"source_key"`
	SourceName string                `json:"source_name"`
	Subject    string                `json:"subject"`
	Section    string                `json:"section"`
	Topic      string                `json:"topic"`
	Blocks     []bankImportBlockJSON `json:"blocks"`
}

type bankMovedPicture struct {
	context    string
	uploader   *string
	filename   string
	state      string
	storageKey string
	picture    string
	staged     bool
	references int64
}

func importedQuestion(key string, prompt string) bankImportLineJSON {
	options := []templateOptionJSON{{ID: optionID(90, 1), Text: "Paris", Correct: flag(true)}, {ID: optionID(90, 2), Text: "Rome", Correct: flag(false)}}
	return bankImportLineJSON{
		SourceKey: key, SourceName: bankSourceName, Subject: "maths", Section: "algebra", Topic: "equations",
		Blocks: []bankImportBlockJSON{{ID: blockID(90, 1), Type: string(domain.BlockSingleChoice), Prompt: text(prompt), Options: &options, Points: points(2)}},
	}
}

func withPictures(line bankImportLineJSON, names ...string) bankImportLineJSON {
	pictures := make([]bankPictureJSON, 0, len(names))
	for _, name := range names {
		pictures = append(pictures, bankPictureJSON{Picture: name})
	}
	line.Blocks[0].ImageIDs = &pictures
	return line
}

func encodedImportLine(t *testing.T, line bankImportLineJSON) string {
	t.Helper()
	encoded, err := json.Marshal(line)
	if err != nil {
		t.Fatal(err)
	}
	return string(encoded)
}

func writeBankImport(t *testing.T, pictures map[string][]byte, lines ...string) string {
	t.Helper()
	file := filepath.Join(t.TempDir(), bankImportFileName)
	if err := os.WriteFile(file, []byte(strings.Join(lines, "\n")+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if pictures == nil {
		return file
	}
	if err := os.Mkdir(file+".pictures", 0o700); err != nil {
		t.Fatal(err)
	}
	for name, content := range pictures {
		if err := os.WriteFile(filepath.Join(file+".pictures", name), content, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	return file
}

func writeBankFile(t *testing.T, name string, content string) string {
	t.Helper()
	file := filepath.Join(t.TempDir(), name)
	if err := os.WriteFile(file, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return file
}

func (h *authHarness) bankImportService(files *files.Service, storageBytes int64) *bankimport.Service {
	return bankimport.New(bankimport.Dependencies{
		Store: h.store, Clock: h.clock, Random: h.random, Logger: h.logger, Files: files, Exports: h.effects, StorageBytes: storageBytes,
	})
}

func (h *authHarness) bankCommandWith(service *bankimport.Service, args ...string) bankCommandResult {
	var stdout, stderr bytes.Buffer
	command := admin.Command{
		Bank: service, Operator: admin.Operator{UID: bankOperatorUID, Name: bankOperatorName}, Logger: h.logger, Stdout: &stdout, Stderr: &stderr,
	}
	bounded, cancel := context.WithTimeout(context.Background(), bankCommandDeadline)
	defer cancel()
	code := command.Run(bounded, args)
	return bankCommandResult{code: code, stdout: stdout.String(), stderr: stderr.String()}
}

func (h *authHarness) bankCommand(args ...string) bankCommandResult {
	return h.bankCommandWith(h.bankMoves.service(), args...)
}

func (h *authHarness) mustImport(t *testing.T, file string) bankCommandResult {
	t.Helper()
	result := h.bankCommand("bank", "import", file)
	if result.code != admin.ExitOK {
		t.Fatalf("the import exited %d: %s", result.code, result.stderr)
	}
	return result
}

func bankCounts(output string) map[string]string {
	counts := map[string]string{}
	for _, line := range strings.Split(strings.TrimSpace(output), "\n") {
		if name, value, found := strings.Cut(line, "\t"); found {
			counts[name] = value
		}
	}
	return counts
}

func (h *authHarness) bankRows(t *testing.T, query string) int64 {
	t.Helper()
	var count int64
	if err := h.database.Pool.QueryRow(t.Context(), query).Scan(&count); err != nil {
		t.Fatal(err)
	}
	return count
}

func (h *authHarness) bankText(t *testing.T, query string, argument string) string {
	t.Helper()
	var value string
	if err := h.database.Pool.QueryRow(t.Context(), query, argument).Scan(&value); err != nil {
		t.Fatal(err)
	}
	return value
}

func (h *authHarness) importedPictures(t *testing.T, key string) []string {
	t.Helper()
	rows, err := h.database.Pool.Query(t.Context(), bankImportPictureIDs, key)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return ids
}

func (h *authHarness) movedPicture(t *testing.T, id string) bankMovedPicture {
	t.Helper()
	var moved bankMovedPicture
	err := h.database.Pool.QueryRow(t.Context(), `SELECT attachments.context, attachments.uploader_id::text, attachments.filename, attachments.state,
    attachments.storage_key, bank_import_pictures.state, bank_import_pictures.bytes IS NOT NULL,
    (SELECT count(attachment_id) FROM attachment_references WHERE attachment_id = attachments.id AND ref_kind = 'shared_task'
        AND ref_id = bank_import_pictures.shared_task_id)
FROM bank_import_pictures JOIN attachments ON attachments.id = bank_import_pictures.id WHERE bank_import_pictures.id = $1::uuid`, id,
	).Scan(&moved.context, &moved.uploader, &moved.filename, &moved.state, &moved.storageKey, &moved.picture, &moved.staged, &moved.references)
	if err != nil {
		t.Fatal(err)
	}
	return moved
}

func (h *authHarness) tombstone(t *testing.T, key string, restored bool) {
	t.Helper()
	statement := "INSERT INTO bank_tombstones (source_key, created_at) VALUES ($1, now())"
	if restored {
		statement = "INSERT INTO bank_tombstones (source_key, created_at, restored_at) VALUES ($1, now(), now())"
	}
	h.exec(t, statement, key)
}

func refusedWith(err error) string {
	return "refused: " + err.Error()
}

func TestBankImportSkipsEachRefusalByItsReason(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.retireBankNode(t, bankSpareTopic)
	retired := importedQuestion("retired-topic", "Retired?")
	retired.Topic = "inequalities"
	unknown := importedQuestion("unknown-slug", "Unknown?")
	unknown.Section = "geometry"
	material := importedQuestion("material-block", "Material?")
	material.Blocks = append(material.Blocks, bankImportBlockJSON{ID: blockID(90, 2), Type: string(domain.BlockMaterial), MaterialID: text(fixtureID(90, 3))})
	longName := importedQuestion("long-name", "Long?")
	longName.SourceName = strings.Repeat("я", domain.BankSourceNameMaxRunes+1)
	reordered := importedQuestion("reordered-name", "Reordered?")
	reordered.SourceName = "Collection \u202eelbaT"
	file := writeBankImport(t, map[string][]byte{
		"disguised.jpg": pngBytes(t, 3, 3), "notes.png": []byte("plain text, not a picture"), "large.png": make([]byte, domain.BankImportPictureMaxBytes+1),
	},
		encodedImportLine(t, withPictures(importedQuestion("disguised", "Disguised?"), "disguised.jpg")),
		encodedImportLine(t, withPictures(importedQuestion("not-a-picture", "Text?"), "notes.png")),
		encodedImportLine(t, withPictures(importedQuestion("large", "Large?"), "large.png")),
		encodedImportLine(t, withPictures(importedQuestion("slash", "Slash?"), "nested/inner.png")),
		encodedImportLine(t, withPictures(importedQuestion("dots", "Dots?"), "..parent.png")),
		encodedImportLine(t, withPictures(importedQuestion("linked", "Linked?"), "linked.png")),
		encodedImportLine(t, importedQuestion("bold", "<b>Bold</b>")),
		encodedImportLine(t, importedQuestion("math", "<math><mi>x</mi></math>")),
		encodedImportLine(t, importedQuestion("svg", "<svg onload=x>")),
		encodedImportLine(t, importedQuestion("comment", "Hidden <!-- note -->")),
		encodedImportLine(t, material),
		encodedImportLine(t, unknown),
		encodedImportLine(t, retired),
		encodedImportLine(t, longName),
		encodedImportLine(t, reordered),
		encodedImportLine(t, importedQuestion("...", "Dots key?")),
		encodedImportLine(t, importedQuestion("oversized", strings.Repeat("a", domain.BankImportMaxLineBytes))),
	)
	outside := writeBankFile(t, "outside.png", string(pngBytes(t, 4, 4)))
	if err := os.Symlink(outside, filepath.Join(file+".pictures", "linked.png")); err != nil {
		t.Fatal(err)
	}

	result := h.bankCommand("bank", "import", file)

	if result.code != admin.ExitOK {
		t.Fatalf("the import exited %d: %s", result.code, result.stderr)
	}
	counts := bankCounts(result.stdout)
	expected := map[string]string{
		"imported": "0", "updated": "0", "unchanged": "0", "skipped": "17", "skipped_malformed": "1", "pictures_staged": "0", "skipped_picture_type": "2",
		"skipped_picture_too_large": "1", "skipped_picture_name": "3", "skipped_markup": "4", "skipped_answer_type": "1", "skipped_unknown_node": "1",
		"skipped_retired_node": "1", "skipped_field_too_long": "1", "skipped_source_key": "1", "skipped_line_too_long": "1",
	}
	for name, value := range expected {
		if counts[name] != value {
			t.Errorf("%s printed %q instead of %q", name, counts[name], value)
		}
	}
	if left := h.bankRows(t, `SELECT (SELECT count(id) FROM shared_tasks) + (SELECT count(id) FROM bank_import_pictures)
    + (SELECT count(shared_task_id) FROM bank_import_updates) + (SELECT count(id) FROM attachments WHERE context = 'bank_import')`); left != 0 {
		t.Fatalf("the refused lines left %d rows behind", left)
	}
}

func (h *authHarness) importSinglePicture(t *testing.T, picture []byte) bankCommandResult {
	t.Helper()
	file := writeBankImport(t, map[string][]byte{"diagram.png": picture},
		encodedImportLine(t, withPictures(importedQuestion("pictured", "Pictured?"), "diagram.png")))
	return h.bankCommand("bank", "import", file)
}

func assertOnlyPictureSkip(t *testing.T, h *authHarness, result bankCommandResult, reason domain.BankImportSkip, other domain.BankImportSkip) {
	t.Helper()
	if result.code != admin.ExitOK {
		t.Fatalf("the import exited %d: %s", result.code, result.stderr)
	}
	counts := bankCounts(result.stdout)
	expected := map[string]string{
		"imported": "0", "skipped": "1", "pictures_staged": "0", "skipped_" + string(reason): "1", "skipped_" + string(other): "",
	}
	for name, value := range expected {
		if counts[name] != value {
			t.Errorf("%s printed %q instead of %q", name, counts[name], value)
		}
	}
	if left := h.bankRows(t, `SELECT (SELECT count(id) FROM shared_tasks) + (SELECT count(id) FROM bank_import_pictures)
    + (SELECT count(id) FROM attachments WHERE context = 'bank_import')`); left != 0 {
		t.Fatalf("the refused picture left %d rows behind", left)
	}
}

func TestBankImportRefusesAPictureWithoutDimensionsAsItsType(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	sizeless := pngWithDeclaredWidth(t, 0)

	result := h.importSinglePicture(t, sizeless)

	assertOnlyPictureSkip(t, h, result, domain.BankSkipPictureType, domain.BankSkipPictureLarge)
}

func TestBankImportRefusesAPictureAbove50MegapixelsAsTooLarge(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	huge := pngWithDeclaredWidth(t, domain.PreviewMaxPixels+1)

	result := h.importSinglePicture(t, huge)

	assertOnlyPictureSkip(t, h, result, domain.BankSkipPictureLarge, domain.BankSkipPictureType)
}

func TestBankImportCreatesUnlistedTasks(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	second := importedQuestion("second", "Send your work")
	second.Blocks = []bankImportBlockJSON{{
		ID: blockID(90, 1), Type: string(domain.BlockFile), Prompt: text("Send your work"), Points: points(2),
		AllowedKinds: textList("pdf"), AllowedExtensions: textList(".pdf"), MaxFiles: points(1), AllowTextAnswer: flag(true),
	}}
	file := writeBankImport(t, nil, encodedImportLine(t, importedQuestion("first", "First?")), "", encodedImportLine(t, second))

	result := h.bankCommand("bank", "import", file)

	counts := bankCounts(result.stdout)
	if result.code != admin.ExitOK || counts["imported"] != "2" || counts["skipped"] != "0" || counts["run"] == "" {
		t.Fatalf("the import exited %d and printed %q", result.code, result.stdout)
	}
	for _, key := range []string{"first", "second"} {
		if state := h.bankText(t, bankTaskState, key); state != string(domain.SharedTaskUnlisted) {
			t.Errorf("the task %s is %s", key, state)
		}
	}
	if ext := h.bankText(t, "SELECT blocks -> 0 -> 'allowed_extensions' ->> 0 FROM shared_tasks WHERE source_key = $1", "second"); ext != ".pdf" {
		t.Fatalf("imported extension = %q", ext)
	}
	if allowed := h.bankText(t, "SELECT blocks -> 0 ->> 'allow_text_answer' FROM shared_tasks WHERE source_key = $1", "second"); allowed != "true" {
		t.Fatalf("the imported file question has allow_text_answer %q", allowed)
	}
	if h.bankRows(t, "SELECT count(DISTINCT source_order) FROM shared_tasks WHERE import_digest IS NOT NULL") != 2 {
		t.Fatal("the imported tasks share a source order or lack a digest")
	}
	logs := h.logs.String()
	for _, record := range []string{`"msg":"bank.import"`, `"subcommand":"bank import"`, `"operator_uid":"` + bankOperatorUID + `"`,
		`"operator":"` + bankOperatorName + `"`, `"run_id":"` + counts["run"] + `"`, `"imported":2`} {
		if !strings.Contains(logs, record) {
			t.Errorf("the records lack %s", record)
		}
	}
}

func TestBankReimportCountsUnchangedAndUpdatedLines(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.mustImport(t, writeBankImport(t, nil, encodedImportLine(t, importedQuestion("same", "Same?")), encodedImportLine(t, importedQuestion("edited", "Before?"))))
	second := writeBankImport(t, nil, encodedImportLine(t, importedQuestion("same", "Same?")), encodedImportLine(t, importedQuestion("edited", "After?")))

	result := h.bankCommand("bank", "import", second)

	counts := bankCounts(result.stdout)
	if result.code != admin.ExitOK || counts["imported"] != "0" || counts["unchanged"] != "1" || counts["updated"] != "1" {
		t.Fatalf("the re-import exited %d and printed %q", result.code, result.stdout)
	}
	if prompt := h.bankText(t, bankTaskPrompt, "edited"); prompt != "After?" {
		t.Fatalf("the updated task holds %q", prompt)
	}
	if h.countRows(t, bankImportedTasks, "same") != 1 || h.countRows(t, bankImportedTasks, "edited") != 1 {
		t.Fatal("the re-import duplicated a task")
	}
}

func TestBankImportResumesAnInterruptedRun(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	picture := pngBytes(t, 5, 5)
	file := writeBankImport(t, map[string][]byte{"diagram.png": picture},
		encodedImportLine(t, importedQuestion("before-stop", "Before?")),
		encodedImportLine(t, withPictures(importedQuestion("at-stop", "Pictured?"), "diagram.png")),
		encodedImportLine(t, importedQuestion("after-stop", "After?")),
	)
	interrupted := h.bankCommandWith(h.bankImportService(h.files, 1), "bank", "import", file)
	run := bankCounts(interrupted.stdout)["run"]

	result := h.bankCommand("bank", "import", file, "--run", run)

	counts := bankCounts(result.stdout)
	if interrupted.code != admin.ExitRefused || strings.TrimSpace(interrupted.stderr) != refusedWith(bankimport.ErrStorageBound) {
		t.Fatalf("the interrupted import exited %d: %s", interrupted.code, interrupted.stderr)
	}
	if result.code != admin.ExitOK || counts["run"] != run || counts["imported"] != "3" || counts["unchanged"] != "0" || counts["pictures_staged"] != "1" {
		t.Fatalf("the resumed import exited %d and printed %q", result.code, result.stdout)
	}
	for _, key := range []string{"before-stop", "at-stop", "after-stop"} {
		if h.countRows(t, bankImportedTasks, key) != 1 {
			t.Errorf("the resumed run holds the task %s %d times", key, h.countRows(t, bankImportedTasks, key))
		}
	}
}

func TestBankImportSkipsTombstonedKeys(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.tombstone(t, "taken-down", false)
	h.tombstone(t, "restored", true)
	file := writeBankImport(t, nil, encodedImportLine(t, importedQuestion("taken-down", "Gone?")), encodedImportLine(t, importedQuestion("restored", "Back?")))

	result := h.bankCommand("bank", "import", file)

	counts := bankCounts(result.stdout)
	if result.code != admin.ExitOK || counts["skipped_tombstoned"] != "1" || counts["imported"] != "1" {
		t.Fatalf("the import exited %d and printed %q", result.code, result.stdout)
	}
	if h.countRows(t, bankImportedTasks, "taken-down") != 0 || h.countRows(t, bankImportedTasks, "restored") != 1 {
		t.Fatal("the import did not follow the tombstones")
	}
}

func TestBankPictureMoveStoresStagedPictures(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.mustImport(t, writeBankImport(t, map[string][]byte{"diagram.png": pngBytes(t, 3, 3), "chart.png": pngBytes(t, 6, 2)},
		encodedImportLine(t, withPictures(importedQuestion("pictured", "Pictured?"), "diagram.png", "chart.png"))))
	pictures := h.importedPictures(t, "pictured")

	h.tick(t)

	if len(pictures) != 2 {
		t.Fatalf("the import staged %d pictures", len(pictures))
	}
	for index, id := range pictures {
		moved := h.movedPicture(t, id)
		filename := []string{"image-1.png", "image-2.png"}[index]
		if moved.context != string(domain.ContextBankImport) || moved.uploader != nil || moved.filename != filename ||
			moved.state != string(domain.AttachmentBound) || moved.picture != string(domain.BankPictureMoved) || moved.staged || moved.references != 1 {
			t.Errorf("the picture %s moved as %+v", id, moved)
		}
		if !strings.HasPrefix(moved.storageKey, domain.BankImportKeyPrefix) || strings.Contains(moved.storageKey, id) || !h.objectExists(t, moved.storageKey) {
			t.Errorf("the picture %s was stored under an unexpected key", id)
		}
	}
	if h.bankRows(t, "SELECT count(attachment_id) FROM upload_intents") != 0 {
		t.Fatal("the move left an upload intent")
	}
}

func operatorWebPChunk(t *testing.T, fourCC string, body []byte) []byte {
	t.Helper()
	chunk := binary.LittleEndian.AppendUint32([]byte(fourCC), length32(t, len(body)))
	chunk = append(chunk, body...)
	if len(body)%2 == 1 {
		chunk = append(chunk, 0)
	}
	return chunk
}

func operatorWebPWithMetadata(t *testing.T) []byte {
	t.Helper()
	const widthLess, heightLess = 63, 47
	extended := []byte{0x08 | 0x04, 0, 0, 0, widthLess, 0, 0, heightLess, 0, 0}
	lossless := []byte{
		0x2f, 0x3f, 0xc0, 0x0b, 0x00, 0x07, 0x50, 0xa5, 0x92, 0x54, 0xaf, 0xff,
		0x01, 0x20, 0x21, 0xfc, 0x5f, 0x2f, 0x46, 0xf4, 0x3f, 0xf5, 0x03,
	}
	data := []byte("RIFF\x00\x00\x00\x00WEBP")
	data = append(data, operatorWebPChunk(t, "VP8X", extended)...)
	data = append(data, operatorWebPChunk(t, "VP8L", lossless)...)
	data = append(data, operatorWebPChunk(t, "EXIF", []byte("GPS 55.7558N 37.6173E"))...)
	data = append(data, operatorWebPChunk(t, "XMP ", []byte("<x:xmpmeta>creator</x:xmpmeta>"))...)
	binary.LittleEndian.PutUint32(data[4:], length32(t, len(data)-8))
	return data
}

func TestBankPictureMoveStoresImportedPicturesWithoutTheirMetadata(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.mustImport(t, writeBankImport(t, map[string][]byte{"map.jpg": pictureWithLocation(t), "sticker.webp": operatorWebPWithMetadata(t)},
		encodedImportLine(t, withPictures(importedQuestion("located", "Located?"), "map.jpg", "sticker.webp"))))
	pictures := h.importedPictures(t, "located")

	h.tick(t)

	if len(pictures) != 2 {
		t.Fatalf("the import staged %d pictures", len(pictures))
	}
	for index, id := range pictures {
		moved := h.movedPicture(t, id)
		stored, found := h.storedObject(t, moved.storageKey)
		filename := []string{"image-1.jpg", "image-2.webp"}[index]
		if !found || moved.filename != filename || moved.picture != string(domain.BankPictureMoved) {
			t.Fatalf("the picture %s moved as %+v, stored %t", id, moved, found)
		}
		if index == 1 {
			decoded, format, err := image.Decode(bytes.NewReader(stored))
			if err != nil {
				t.Fatalf("decode the stored WebP: %v", err)
			}
			if format != "webp" || decoded.Bounds().Size() != (image.Point{X: 64, Y: 48}) {
				t.Fatalf("the stored WebP decoded as %s with size %v", format, decoded.Bounds().Size())
			}
		}
		for _, marker := range []string{"GPS", "Exif", "EXIF", "XMP ", "xmpmeta"} {
			if bytes.Contains(stored, []byte(marker)) {
				t.Errorf("the stored %s kept %q", filename, marker)
			}
		}
	}
}

func TestBankPictureMoveFailsAnAbandonedClaim(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.mustImport(t, writeBankImport(t, map[string][]byte{"diagram.png": pngBytes(t, 3, 3)},
		encodedImportLine(t, withPictures(importedQuestion("pictured", "Pictured?"), "diagram.png"))))
	h.exec(t, "UPDATE bank_import_pictures SET claimed_at = $1::timestamptz", authStart.Add(-24*time.Hour).Format(time.RFC3339))

	h.tick(t)

	if h.countRows(t, bankStagedPictures, string(domain.BankPictureFailed)) != 1 || h.bankRows(t, "SELECT count(id) FROM attachments WHERE context = 'bank_import'") != 0 {
		t.Fatal("the abandoned claim was not marked failed without a new write")
	}
	if !strings.Contains(h.logs.String(), `"kind":"abandoned"`) {
		t.Fatal("the abandoned claim was not recorded with its kind")
	}
}

func TestBankImportRefusesStagingPastTheStorageBound(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	file := writeBankImport(t, map[string][]byte{"diagram.png": pngBytes(t, 3, 3)},
		encodedImportLine(t, withPictures(importedQuestion("pictured", "Pictured?"), "diagram.png")))

	result := h.bankCommandWith(h.bankImportService(h.files, 1), "bank", "import", file)

	run := bankCounts(result.stdout)["run"]
	if result.code != admin.ExitRefused || strings.TrimSpace(result.stderr) != refusedWith(bankimport.ErrStorageBound) || run == "" {
		t.Fatalf("the import exited %d: %q %q", result.code, result.stdout, result.stderr)
	}
	if !strings.Contains(h.logs.String(), `"run_id":"`+run+`","outcome":"refused"`) {
		t.Fatal("the stopped import was not audited with its run")
	}
	if h.countRows(t, bankImportedTasks, "pictured") != 0 || h.bankRows(t, "SELECT count(id) FROM bank_import_pictures") != 0 {
		t.Fatal("the refused import left the task or its picture behind")
	}
}

func TestBankPictureMoveFailsPastTheStorageBound(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.mustImport(t, writeBankImport(t, map[string][]byte{"diagram.png": pngBytes(t, 3, 3)},
		encodedImportLine(t, withPictures(importedQuestion("pictured", "Pictured?"), "diagram.png"))))
	h.bankMoves.use(h.bankImportService(h.files, 1))

	h.tick(t)

	if h.countRows(t, bankStagedPictures, string(domain.BankPictureFailed)) != 1 || h.bankRows(t, "SELECT count(id) FROM attachments WHERE context = 'bank_import'") != 0 {
		t.Fatal("the picture past the bound was not marked failed without storing it")
	}
	if !strings.Contains(h.logs.String(), `"msg":"bank.picture_move_failed"`) || !strings.Contains(h.logs.String(), `"kind":"storage_bound"`) {
		t.Fatal("the failed move was not recorded with its kind")
	}
}

func TestBankPictureMoveFailureLeavesNoObject(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.mustImport(t, writeBankImport(t, map[string][]byte{"diagram.png": pngBytes(t, 3, 3)},
		encodedImportLine(t, withPictures(importedQuestion("pictured", "Pictured?"), "diagram.png"))))
	picture := h.importedPictures(t, "pictured")[0]
	settings := h.storage
	settings.SecretKey = core.NewSecret(core.NewRandomID())
	failing := files.New(files.Dependencies{Store: h.store, Objects: storage.NewS3(settings), Clock: h.clock, Random: h.random, Keys: h.keys, Logger: h.logger})
	h.bankMoves.use(h.bankImportService(failing, testBankStorageBytes))

	h.tick(t)

	moved := h.movedPicture(t, picture)
	if moved.picture != string(domain.BankPictureFailed) || moved.state != string(domain.AttachmentDeleted) || moved.references != 0 {
		t.Fatalf("the failed move left %+v", moved)
	}
	if h.countRows(t, bankIntentCleanups, fmt.Sprintf("%s:%s:intent:%d", domain.KindStorageDelete, picture, domain.UploadInitialCleanup)) != 1 || h.objectExists(t, moved.storageKey) {
		t.Fatal("the failed move did not hand its key to the durable cleanup")
	}
	if h.bankText(t, bankTaskState, "pictured") != string(domain.SharedTaskUnlisted) {
		t.Fatal("the failed move changed the task's state")
	}
}

func (h *authHarness) mustBank(t *testing.T, args ...string) string {
	t.Helper()
	result := h.bankCommand(args...)
	if result.code != admin.ExitOK {
		t.Fatalf("%q exited %d: %s", args, result.code, result.stderr)
	}
	return result.stdout
}

func (h *authHarness) addedNode(t *testing.T, args ...string) string {
	t.Helper()
	return strings.TrimPrefix(strings.TrimSpace(h.mustBank(t, append([]string{"bank", "nodes", "add"}, args...)...)), "done ")
}

func (h *authHarness) listedUpdateWithPicture(t *testing.T) {
	t.Helper()
	h.mustImport(t, writeBankImport(t, nil, encodedImportLine(t, importedQuestion("listed", "Before?"))))
	h.mustBank(t, "bank", "publish", "listed")
	h.mustImport(t, writeBankImport(t, map[string][]byte{"diagram.png": pngBytes(t, 3, 3)},
		encodedImportLine(t, withPictures(importedQuestion("listed", "After?"), "diagram.png"))))
}

func TestBankPendingUpdateOfAListedTaskAppliesAfterItsPictureMoves(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.listedUpdateWithPicture(t)
	picture := h.importedPictures(t, "listed")[0]

	h.tick(t)

	if prompt := h.bankText(t, bankTaskPrompt, "listed"); prompt != "After?" {
		t.Fatalf("the listed task holds %q", prompt)
	}
	if moved := h.movedPicture(t, picture); moved.picture != string(domain.BankPictureMoved) || moved.references != 1 {
		t.Fatalf("the picture moved as %+v", moved)
	}
	if h.bankRows(t, "SELECT count(shared_task_id) FROM bank_import_updates") != 0 || h.bankText(t, bankTaskState, "listed") != string(domain.SharedTaskListed) {
		t.Fatal("the applied update stayed pending or changed the task's state")
	}
}

func TestBankPendingUpdateIsDroppedWhenItsPictureFails(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.listedUpdateWithPicture(t)
	h.bankMoves.use(h.bankImportService(h.files, 1))

	h.tick(t)

	if prompt := h.bankText(t, bankTaskPrompt, "listed"); prompt != "Before?" {
		t.Fatalf("the listed task holds %q", prompt)
	}
	if h.bankRows(t, "SELECT count(shared_task_id) FROM bank_import_updates") != 0 ||
		h.bankRows(t, "SELECT count(attachment_id) FROM attachment_references WHERE ref_kind = 'shared_task'") != 0 {
		t.Fatal("the dropped update or a reference outlived the failed picture")
	}
	if h.countRows(t, bankStagedPictures, string(domain.BankPictureFailed)) != 1 {
		t.Fatal("the picture was not marked failed")
	}
}

func TestBankPublishListsUnlistedTasks(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.mustImport(t, writeBankImport(t, nil, encodedImportLine(t, importedQuestion("first", "First?")), encodedImportLine(t, importedQuestion("second", "Second?"))))

	published := h.bankCommand("bank", "publish", "second", "first", "first")

	if published.code != admin.ExitOK || published.stdout != "listed\tfirst\nlisted\tsecond\n" {
		t.Fatalf("the publication exited %d and printed %q", published.code, published.stdout)
	}
	for _, key := range []string{"first", "second"} {
		if stored := h.bankText(t, bankTaskState, key); stored != string(domain.SharedTaskListed) {
			t.Errorf("the task %s is %s", key, stored)
		}
	}
	for _, record := range []string{`"msg":"bank.publish"`, `"subcommand":"bank publish"`, `"source_keys":["first","second"]`} {
		if !strings.Contains(h.logs.String(), record) {
			t.Errorf("the records lack %s", record)
		}
	}
}

func TestBankUnpublishUnlistsListedTasks(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.mustImport(t, writeBankImport(t, nil, encodedImportLine(t, importedQuestion("withdrawn", "Withdrawn?"))))
	h.mustBank(t, "bank", "publish", "withdrawn")

	unpublished := h.bankCommand("bank", "unpublish", "withdrawn")

	if unpublished.code != admin.ExitOK || unpublished.stdout != "unlisted\twithdrawn\n" {
		t.Fatalf("the withdrawal exited %d and printed %q", unpublished.code, unpublished.stdout)
	}
	if stored := h.bankText(t, bankTaskState, "withdrawn"); stored != string(domain.SharedTaskUnlisted) {
		t.Fatalf("the task is %s", stored)
	}
	if !strings.Contains(h.logs.String(), `"msg":"bank.unpublish"`) || !strings.Contains(h.logs.String(), `"subcommand":"bank unpublish"`) {
		t.Fatal("the withdrawal was not audited")
	}
}

func TestBankPublicationIsAllOrNothing(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.mustImport(t, writeBankImport(t, nil, encodedImportLine(t, importedQuestion("ready", "Ready?"))))

	result := h.bankCommand("bank", "publish", "ready", "missing")

	if result.code != admin.ExitRefused || strings.TrimSpace(result.stderr) != refusedWith(bankimport.ErrUnknownSourceKey) {
		t.Fatalf("the publication exited %d: %s", result.code, result.stderr)
	}
	if h.bankText(t, bankTaskState, "ready") != string(domain.SharedTaskUnlisted) {
		t.Fatal("a refused publication listed a task")
	}
}

func TestBankNodeAddKeepsTheTreesRules(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)

	results := map[string]bankCommandResult{
		"a section":            h.bankCommand("bank", "nodes", "add", "--kind", "section", "--parent", bankSubject, "--exam", bankExam, "--slug", "geometry", "--name-ru", "Геометрия", "--name-en", "Geometry"),
		"a topic":              h.bankCommand("bank", "nodes", "add", "--kind", "topic", "--parent", bankSection, "--slug", "after", "--name-ru", "П", "--name-en", "A"),
		"a topic on a subject": h.bankCommand("bank", "nodes", "add", "--kind", "topic", "--parent", bankSubject, "--slug", "loose", "--name-ru", "Т", "--name-en", "T"),
		"a section on a topic": h.bankCommand("bank", "nodes", "add", "--kind", "section", "--parent", bankTopic, "--slug", "deep", "--name-ru", "Р", "--name-en", "S"),
		"a taken slug":         h.bankCommand("bank", "nodes", "add", "--kind", "subject", "--slug", "maths", "--name-ru", "Ещё", "--name-en", "Again"),
	}

	for _, name := range []string{"a section", "a topic"} {
		if results[name].code != admin.ExitOK || !strings.HasPrefix(results[name].stdout, "done ") {
			t.Errorf("%s exited %d: %s", name, results[name].code, results[name].stderr)
		}
	}
	for name, err := range map[string]error{"a topic on a subject": bankimport.ErrInvalidNode, "a section on a topic": bankimport.ErrInvalidNode, "a taken slug": bankimport.ErrSlugTaken} {
		if results[name].code != admin.ExitRefused || strings.TrimSpace(results[name].stderr) != refusedWith(err) {
			t.Errorf("%s exited %d: %s", name, results[name].code, results[name].stderr)
		}
	}
	section := strings.TrimPrefix(strings.TrimSpace(results["a section"].stdout), "done ")
	if h.countRows(t, "SELECT count(id) FROM bank_nodes WHERE id = $1::uuid AND parent_id = '"+bankSubject+"'::uuid AND exam_id = '"+bankExam+"'::uuid", section) != 1 {
		t.Fatal("the new section is not under its subject and exam")
	}
}

func TestBankNodeRenameKeepsTheNode(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	topic := h.addedNode(t, "--kind", "topic", "--parent", bankSection, "--slug", "triangles", "--name-ru", "Треугольники", "--name-en", "Triangles")

	result := h.bankCommand("bank", "nodes", "rename", topic, "--name-ru", "Треугольники и углы", "--name-en", "Triangles and angles")

	if result.code != admin.ExitOK || result.stdout != "done "+topic+"\n" {
		t.Fatalf("the rename exited %d and printed %q", result.code, result.stdout)
	}
	if h.countRows(t, "SELECT count(id) FROM bank_nodes WHERE id = $1::uuid AND retired_at IS NULL AND name_en = 'Triangles and angles' AND slug = 'triangles'", topic) != 1 {
		t.Fatal("the renamed topic did not keep its slug or take its name")
	}
	if !strings.Contains(h.logs.String(), `"change":"rename","node_id":"`+topic+`"`) {
		t.Fatal("the rename was not audited")
	}
}

func TestBankNodeRetireKeepsTheNode(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	topic := h.addedNode(t, "--kind", "topic", "--parent", bankSection, "--slug", "triangles", "--name-ru", "Треугольники", "--name-en", "Triangles")

	result := h.bankCommand("bank", "nodes", "retire", topic)

	if result.code != admin.ExitOK || result.stdout != "done "+topic+"\n" {
		t.Fatalf("the retirement exited %d and printed %q", result.code, result.stdout)
	}
	if h.countRows(t, "SELECT count(id) FROM bank_nodes WHERE id = $1::uuid AND retired_at IS NOT NULL", topic) != 1 {
		t.Fatal("the retired topic was not kept")
	}
	if !strings.Contains(h.logs.String(), `"operator_uid":"`+bankOperatorUID+`","operator":"`+bankOperatorName+`","change":"retire","node_id":"`+topic+`"`) {
		t.Fatal("the retirement was not audited")
	}
}

func TestBankStructureSetReplacesTheLines(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.exec(t, `INSERT INTO bank_exam_structures (exam_id, subject_id, line, part, count, topic_ids, updated_at)
VALUES ($1::uuid, '`+bankSubject+`'::uuid, 5, 1, 2, ARRAY['`+bankExamTopic+`'::uuid], now()),
    ($1::uuid, '`+bankSubject+`'::uuid, 6, 2, 1, ARRAY['`+bankExamTopic+`'::uuid], now())`, bankExam)
	file := writeBankFile(t, "structure.json", `{"lines":[{"part":1,"line":7,"count":3,"topics":["`+bankExamTopic+`","`+bankTopic+`"]}]}`)

	result := h.bankCommand("bank", "structures", "set", bankExam, bankSubject, file)

	if result.code != admin.ExitOK || result.stdout != "lines\t1\n" {
		t.Fatalf("the structure exited %d and printed %q", result.code, result.stdout)
	}
	if h.countRows(t, "SELECT count(line) FROM bank_exam_structures WHERE exam_id = $1::uuid AND line = 7 AND count = 3 AND cardinality(topic_ids) = 2", bankExam) != 1 ||
		h.countRows(t, "SELECT count(line) FROM bank_exam_structures WHERE exam_id = $1::uuid", bankExam) != 1 {
		t.Fatal("the structure's lines were not replaced")
	}
	if !strings.Contains(h.logs.String(), `"msg":"bank.structures"`) || !strings.Contains(h.logs.String(), `"lines":1`) {
		t.Fatal("the structure change was not audited")
	}
}

func TestBankStructureSetRefusesUnknownTopics(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.exec(t, `INSERT INTO bank_exam_structures (exam_id, subject_id, line, part, count, topic_ids, updated_at)
VALUES ($1::uuid, '`+bankSubject+`'::uuid, 5, 1, 2, ARRAY['`+bankExamTopic+`'::uuid], now())`, bankExam)
	file := writeBankFile(t, "structure.json", `{"lines":[{"part":1,"line":7,"count":1,"topics":["`+bankExamTopic+`"]},
{"part":1,"line":8,"count":1,"topics":["`+randomCardID+`"]}]}`)

	result := h.bankCommand("bank", "structures", "set", bankExam, bankSubject, file)

	if result.code != admin.ExitRefused || strings.TrimSpace(result.stderr) != refusedWith(bankimport.ErrInvalidStructure) {
		t.Fatalf("the structure exited %d: %s", result.code, result.stderr)
	}
	if h.countRows(t, "SELECT count(line) FROM bank_exam_structures WHERE exam_id = $1::uuid AND line = 5", bankExam) != 1 ||
		h.countRows(t, "SELECT count(line) FROM bank_exam_structures WHERE exam_id = $1::uuid", bankExam) != 1 {
		t.Fatal("the refused structure changed the lines")
	}
}

func TestBankNodeListEscapesControlCharacters(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.exec(t, `INSERT INTO bank_nodes (id, kind, slug, name_ru, name_en, position, updated_at)
VALUES ($1::uuid, 'subject', 'escaped', E'Bell\u0007 next\u0085', E'Red \u001b[31m done\u007f \u202eevil', 0, now())`, bankSubject)

	result := h.bankCommand("bank", "nodes", "list")

	expected := bankSubject + "\tsubject\t-\t-\tescaped\tBell\\u{7} next\\u{85}\tRed \\u{1b}[31m done\\u{7f} \\u{202e}evil\tactive\n"
	if result.code != admin.ExitOK || result.stdout != expected {
		t.Fatalf("the list exited %d and printed %q", result.code, result.stdout)
	}
}

func TestBankEscapeCoversEveryControlClass(t *testing.T) {
	t.Parallel()
	cases := map[string]string{"\\": `\u{5c}`, "\u2028\u2029": `\u{2028}\u{2029}`, "\x00\x1f": `\u{0}\u{1f}`, "\x1b": `\u{1b}`, "\x7f\u0080\u009f": `\u{7f}\u{80}\u{9f}`, "\u200b\u202e\ufeff": `\u{200b}\u{202e}\u{feff}`}

	escaped := map[string]string{}
	for raw := range cases {
		escaped[raw] = admin.Escape("a" + raw + "b")
	}

	for raw, expected := range cases {
		if escaped[raw] != "a"+expected+"b" {
			t.Errorf("%q escaped to %q", raw, escaped[raw])
		}
	}
}

func TestBankStatusCountsTheBank(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	h.mustImport(t, writeBankImport(t, map[string][]byte{"diagram.png": pngBytes(t, 3, 3)},
		encodedImportLine(t, withPictures(importedQuestion("pictured", "Pictured?"), "diagram.png")), encodedImportLine(t, importedQuestion("plain", "Plain?"))))
	h.bankCommand("bank", "publish", "plain")
	h.tombstone(t, "gone", false)
	h.tombstone(t, "back", true)
	stored := h.bankRows(t, "SELECT sum(size_bytes)::bigint FROM bank_import_pictures")

	result := h.bankCommand("bank", "status")

	expected := map[string]string{
		"tasks_unlisted": "1", "tasks_listed": "1", "tasks_taken_down": "0", "pictures_staged": "1", "pictures_moved": "0", "pictures_failed": "0",
		"tombstones": "1", "stored_bytes": strconv.FormatInt(stored, 10), "storage_bytes": strconv.FormatInt(testBankStorageBytes, 10),
	}
	counts := bankCounts(result.stdout)
	if result.code != admin.ExitOK || len(counts) != len(expected) {
		t.Fatalf("the status exited %d and printed %q", result.code, result.stdout)
	}
	for name, value := range expected {
		if counts[name] != value {
			t.Errorf("%s printed %q instead of %q", name, counts[name], value)
		}
	}
}

func TestBankCommandExitCodes(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	finishedFile := writeBankImport(t, map[string][]byte{"diagram.png": pngBytes(t, 3, 3)},
		encodedImportLine(t, withPictures(importedQuestion("pictured", "Pictured?"), "diagram.png")),
		encodedImportLine(t, importedQuestion("plain", "Plain?")), encodedImportLine(t, importedQuestion("tombstoned", "Gone?")),
		encodedImportLine(t, importedQuestion("down", "Down?")))
	finishedRun := bankCounts(h.mustImport(t, finishedFile).stdout)["run"]
	h.tombstone(t, "tombstoned", false)
	h.mustBank(t, "bank", "takedown", "down", "--ordinary")
	stoppedFile := writeBankImport(t, map[string][]byte{"stopped.png": pngBytes(t, 4, 4)},
		encodedImportLine(t, withPictures(importedQuestion("stopped", "Stopped?"), "stopped.png")))
	stoppedRun := bankCounts(h.bankCommandWith(h.bankImportService(h.files, 1), "bank", "import", stoppedFile).stdout)["run"]
	undigestedFile := writeBankImport(t, map[string][]byte{"undigested.png": pngBytes(t, 4, 4)},
		encodedImportLine(t, withPictures(importedQuestion("undigested", "Undigested?"), "undigested.png")))
	undigestedRun := bankCounts(h.bankCommandWith(h.bankImportService(h.files, 1), "bank", "import", undigestedFile).stdout)["run"]
	h.exec(t, "UPDATE bank_import_runs SET file_digest = NULL WHERE id = $1::uuid", undigestedRun)
	linkedFolder := writeBankImport(t, nil, encodedImportLine(t, importedQuestion("linked-folder", "Linked?")))
	if err := os.Symlink(t.TempDir(), linkedFolder+".pictures"); err != nil {
		t.Fatal(err)
	}
	structure := writeBankFile(t, "structure.json", `{"lines":[{"part":1,"line":7,"count":1,"topics":["`+randomCardID+`"]}]}`)
	refusals := map[string]struct {
		args []string
		err  error
	}{
		"an unknown source key":    {[]string{"bank", "publish", "missing"}, bankimport.ErrUnknownSourceKey},
		"a tombstoned key":         {[]string{"bank", "publish", "tombstoned"}, bankimport.ErrTombstoned},
		"a wrong state":            {[]string{"bank", "unpublish", "plain"}, bankimport.ErrWrongState},
		"a staged picture":         {[]string{"bank", "publish", "pictured"}, bankimport.ErrPicturesStaged},
		"an unknown node":          {[]string{"bank", "nodes", "retire", randomCardID}, bankimport.ErrUnknownNode},
		"an invalid node":          {[]string{"bank", "nodes", "add", "--kind", "exam", "--parent", bankSubject, "--slug", "x", "--name-ru", "Э", "--name-en", "E"}, bankimport.ErrInvalidNode},
		"a taken slug":             {[]string{"bank", "nodes", "add", "--kind", "exam", "--slug", "olympiad", "--name-ru", "Э", "--name-en", "E"}, bankimport.ErrSlugTaken},
		"an invalid structure":     {[]string{"bank", "structures", "set", bankExam, bankSubject, structure}, bankimport.ErrInvalidStructure},
		"a missing import file":    {[]string{"bank", "import", filepath.Join(t.TempDir(), "absent.jsonl")}, bankimport.ErrImportFile},
		"a linked picture folder":  {[]string{"bank", "import", linkedFolder}, bankimport.ErrPictureFolder},
		"a finished run":           {[]string{"bank", "import", finishedFile, "--run", finishedRun}, bankimport.ErrRunFinished},
		"an unknown run":           {[]string{"bank", "import", writeBankImport(t, nil, encodedImportLine(t, importedQuestion("x", "X?"))), "--run", randomCardID}, bankimport.ErrUnknownRun},
		"another file for a run":   {[]string{"bank", "import", writeBankImport(t, nil, encodedImportLine(t, importedQuestion("stopped", "Other?"))), "--run", stoppedRun}, bankimport.ErrRunFile},
		"a run before the digest":  {[]string{"bank", "import", undigestedFile, "--run", undigestedRun}, bankimport.ErrRunFile},
		"an unknown takedown":      {[]string{"bank", "takedown", "missing", "--legal"}, bankimport.ErrUnknownSourceKey},
		"a repeated takedown":      {[]string{"bank", "takedown", "down", "--ordinary"}, bankimport.ErrWrongState},
		"a restore of no takedown": {[]string{"bank", "restore", "plain"}, bankimport.ErrWrongState},
		"an unknown restore":       {[]string{"bank", "restore", "missing"}, bankimport.ErrUnknownSourceKey},
	}
	usages := [][]string{
		{"bank"}, {"bank", "nodes"}, {"bank", "import"}, {"bank", "publish"}, {"bank", "status", "extra"}, {"bank", "nodes", "add", "--kind", "topic"},
		{"bank", "import", "file", "--run", "not-an-identifier"}, {"bank", "structures", "set", bankExam, bankSubject}, {"bank", "takedown", "plain"},
		{"bank", "takedown"}, {"bank", "takedown", "plain", "--ordinary", "--legal"}, {"bank", "takedown", "plain", "--soft"}, {"bank", "takedown", "--legal"},
		{"bank", "restore"}, {"bank", "restore", "plain", "extra"},
	}

	refused := map[string]bankCommandResult{}
	for name, refusal := range refusals {
		refused[name] = h.bankCommand(refusal.args...)
	}
	used := make([]bankCommandResult, 0, len(usages))
	for _, args := range usages {
		used = append(used, h.bankCommand(args...))
	}
	succeeded := h.bankCommand("bank", "status")

	for name, refusal := range refusals {
		if refused[name].code != admin.ExitRefused || strings.TrimSpace(refused[name].stderr) != refusedWith(refusal.err) {
			t.Errorf("%s exited %d: %q", name, refused[name].code, refused[name].stderr)
		}
	}
	for index, result := range used {
		if result.code != admin.ExitUsage || !strings.HasPrefix(result.stderr, "usage:") {
			t.Errorf("%q exited %d: %q", usages[index], result.code, result.stderr)
		}
	}
	if succeeded.code != admin.ExitOK || succeeded.stderr != "" {
		t.Errorf("the status exited %d: %q", succeeded.code, succeeded.stderr)
	}
	if !strings.Contains(h.logs.String(), `"subcommand":"bank publish","outcome":"refused"`) ||
		!strings.Contains(h.logs.String(), `"subcommand":"unknown","outcome":"usage"`) {
		t.Fatal("the refusals and usages were not recorded")
	}
}

func TestBankOperatorRecordsCarryNoContent(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	const promptSentinel, sourceSentinel, pictureSentinel = "Prompt sentinel", "Source sentinel", "picturesentinel.png"
	line := withPictures(importedQuestion("recorded", promptSentinel), pictureSentinel)
	line.SourceName = sourceSentinel
	file := writeBankImport(t, map[string][]byte{pictureSentinel: pngBytes(t, 3, 3)}, encodedImportLine(t, line),
		encodedImportLine(t, importedQuestion("<b>refused", promptSentinel)))
	structure := writeBankFile(t, "structure.json", `{"lines":[{"part":1,"line":7,"count":1,"topics":["`+bankExamTopic+`"]}]}`)

	imported := h.bankCommand("bank", "import", file)
	h.tick(t)
	results := []bankCommandResult{
		imported,
		h.bankCommand("bank", "publish", "recorded"),
		h.bankCommand("bank", "unpublish", "recorded"),
		h.bankCommand("bank", "status"),
		h.bankCommand("bank", "nodes", "list"),
		h.bankCommand("bank", "nodes", "add", "--kind", "topic", "--parent", bankSection, "--slug", "sentinel", "--name-ru", "Имя-метка", "--name-en", "Name sentinel"),
		h.bankCommand("bank", "nodes", "rename", bankSpareTopic, "--name-ru", "Новое имя-метка", "--name-en", "Renamed sentinel"),
		h.bankCommand("bank", "nodes", "retire", bankSpareTopic),
		h.bankCommand("bank", "structures", "set", bankExam, bankSubject, structure),
		h.bankCommand("bank", "takedown", "recorded", "--legal"),
		h.bankCommand("bank", "restore", "recorded"),
	}
	records := h.logs.String()

	for index, result := range results {
		if result.code != admin.ExitOK {
			t.Errorf("command %d exited %d: %s", index, result.code, result.stderr)
		}
	}
	for _, value := range []string{
		promptSentinel, sourceSentinel, pictureSentinel, "Paris", "Rome", filepath.Dir(file), "image-1.png", "Name sentinel", "Имя-метка",
		"Renamed sentinel", "Maths", "Математика", "Equations",
	} {
		if strings.Contains(records, value) {
			t.Errorf("the records hold %q", value)
		}
	}
	for _, record := range []string{`"msg":"bank.picture_moved"`, `"msg":"bank.import"`, `"msg":"bank.structures"`, `"subcommand":"bank status"`, `"subcommand":"bank nodes list"`,
		`"msg":"bank.takedown"`, `"msg":"bank.restore"`} {
		if !strings.Contains(records, record) {
			t.Errorf("the records lack %s", record)
		}
	}
}
