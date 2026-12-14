package api_test

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
)

var forbiddenSharedKeys = []string{"correct", "accepted_answers", "value", "tolerance", "scoring", "explanation", "points"}

func sharedChoiceBlock(group byte) templateBlockJSON {
	return singleChoiceBlock(blockID(group, 1), "Capital?", optionID(group, 1), optionID(group, 2))
}

func sharedQuestionBlocks(group byte) []templateBlockJSON {
	multiple := []templateOptionJSON{
		{ID: optionID(group, 3), Text: "Two", Correct: flag(true)}, {ID: optionID(group, 4), Text: "Three", Correct: flag(true)},
		{ID: optionID(group, 5), Text: "Four", Correct: flag(false)},
	}
	return []templateBlockJSON{
		instructionBlock(blockID(group, 9), "Read the tasks"),
		sharedChoiceBlock(group),
		{ID: blockID(group, 2), Type: string(domain.BlockMultipleChoice), Prompt: text("Primes?"), Options: &multiple, Scoring: text("partial"), Points: points(2)},
		{ID: blockID(group, 3), Type: string(domain.BlockShortText), Prompt: text("Animal?"), AcceptedAnswers: textList("кошка"), Points: points(1),
			Explanation: text("A cat")},
		{ID: blockID(group, 4), Type: string(domain.BlockShortNumber), Prompt: text("Half of seven?"), Value: text("3.5"), Tolerance: text("0.1"),
			Points: points(1)},
		{ID: blockID(group, 5), Type: string(domain.BlockLongText), Prompt: text("Explain"), MaxLength: points(2000), Points: points(3)},
		fileBlock(blockID(group, 6), string(domain.AnswerFileImages)),
	}
}

func noOptions() *[]string {
	return &[]string{}
}

func (h *authHarness) listedSharedTask(t *testing.T, n byte, order int64, place bankPlaceJSON, blocks ...templateBlockJSON) string {
	t.Helper()
	h.createSharedTask(t, sharedTaskFixture{id: sharedTaskID(n), order: order, state: domain.SharedTaskListed, place: place, blocks: blocks})
	return sharedTaskID(n)
}

func sharedIDsOf(page bankSharedPageBody) []string {
	ids := make([]string, 0, len(page.Items))
	for _, item := range page.Items {
		ids = append(ids, item.ID)
	}
	return ids
}

func ownIDsOf(page bankOwnPageBody) []string {
	ids := make([]string, 0, len(page.Items))
	for _, item := range page.Items {
		ids = append(ids, item.ID)
	}
	return ids
}

func keysIn(t *testing.T, raw json.RawMessage) []string {
	t.Helper()
	var object map[string]json.RawMessage
	if err := json.Unmarshal(raw, &object); err != nil {
		t.Fatal(err)
	}
	keys := make([]string, 0, len(object))
	for key, value := range object {
		keys = append(keys, key)
		if key != "options" {
			continue
		}
		var options []json.RawMessage
		if err := json.Unmarshal(value, &options); err != nil {
			t.Fatal(err)
		}
		for _, option := range options {
			keys = append(keys, keysIn(t, option)...)
		}
	}
	return keys
}

func sharedBlockKeys(t *testing.T, task json.RawMessage) []string {
	t.Helper()
	var decoded struct {
		Blocks []json.RawMessage `json:"blocks"`
	}
	if err := json.Unmarshal(task, &decoded); err != nil {
		t.Fatal(err)
	}
	var keys []string
	for _, block := range decoded.Blocks {
		keys = append(keys, keysIn(t, block)...)
	}
	return keys
}

func sharedSearchTasks(t *testing.T, answer response) []json.RawMessage {
	t.Helper()
	var decoded struct {
		Items []json.RawMessage `json:"items"`
	}
	if err := json.Unmarshal([]byte(answer.body), &decoded); err != nil {
		t.Fatal(err)
	}
	return decoded.Items
}

func TestUnlistedSharedTasksAnswerLikeRandomIdentifiers(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	listed := h.listedSharedTask(t, 62, 1, bankPlainPlace, sharedChoiceBlock(62))
	hidden := map[byte]domain.SharedTaskState{63: domain.SharedTaskUnlisted, 64: domain.SharedTaskTakenDown}
	for n, state := range hidden {
		h.listedSharedTask(t, n, int64(n), bankPlainPlace, imageQuestion(blockID(65, n), bankImportPictureID(n)))
		h.bindBankImportPicture(t, sharedTaskID(n), bankImportPictureID(n), "image-1.png")
		h.setSharedTaskState(t, sharedTaskID(n), state)
	}
	check := bankCheckJSON{BlockID: blockID(65, 1), OptionIDs: textList(optionID(65, 1))}
	randomRead := h.sharedBankTaskAnswer(t, token, randomCardID)
	randomCheck := h.checkSharedBankTask(t, token, randomCardID, check)
	randomSolution := h.sharedBankSolution(t, token, randomCardID)
	randomMint, _ := h.addressOf(t, token, fixtureID(66, 1), "?ref=shared_task:"+randomCardID)

	answers := map[string][2]response{}
	for n := range hidden {
		id := sharedTaskID(n)
		mint, _ := h.addressOf(t, token, bankImportPictureID(n), "?ref=shared_task:"+id)
		answers[id+" read"] = [2]response{h.sharedBankTaskAnswer(t, token, id), randomRead}
		answers[id+" check"] = [2]response{h.checkSharedBankTask(t, token, id, check), randomCheck}
		answers[id+" solution"] = [2]response{h.sharedBankSolution(t, token, id), randomSolution}
		answers[id+" mint"] = [2]response{mint, randomMint}
	}
	shared := h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{})
	own := h.searchBank(t, token, bankOwnSearchRoute, bankSearchJSON{})

	for name, pair := range answers {
		if pair[0].status != http.StatusNotFound || refusal(t, pair[0]) != refusal(t, pair[1]) {
			t.Errorf("the %s answered %s, a random identifier %s", name, describe(pair[0]), describe(pair[1]))
		}
	}
	h.mustAnswer(t, shared, http.StatusOK)
	if page := decodeLibrary[bankSharedPageBody](t, shared); !slices.Equal(sharedIDsOf(page), []string{listed}) || page.Total != 1 {
		t.Fatalf("the shared search answered %+v", page)
	}
	h.mustAnswer(t, own, http.StatusOK)
	if page := decodeLibrary[bankOwnPageBody](t, own); len(page.Items) != 0 || page.Total != 0 {
		t.Fatalf("the own search answered %+v", page)
	}
}

func truncatedCursor(cursor *string) *string {
	if cursor == nil || len(*cursor) < 20 {
		return text("")
	}
	return text((*cursor)[:20])
}

func forgedOwnCursor(title []byte) *string {
	unfiltered := sha256.Sum256([]byte("3:own;" + strings.Repeat("-;", 9)))
	payload := append([]byte{2}, unfiltered[:]...)
	payload = append(payload, make([]byte, 16)...)
	payload = append(payload, title...)
	return text(base64.RawURLEncoding.EncodeToString(payload))
}

func TestOwnBankSearchReturnsOnlyTheCallersTasks(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	_, ownerToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	_, otherToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, newcomerEmail)
	folder := h.createFolder(t, ownerToken, "Unit", nil)
	var owned []string
	for index := range domain.BankSearchPage + 1 {
		task := h.createBankTask(t, ownerToken, fmt.Sprintf("Task %02d", index+1), &folder.ID, bankPlainPlace, instructionBlock(blockID(67, byte(index+1)), "Read"))
		owned = append(owned, task.ID)
	}
	foreign := h.createBankTask(t, otherToken, "Task 99", nil, bankPlainPlace, instructionBlock(blockID(68, 1), "Read"))

	ownerFirst := decodeLibrary[bankOwnPageBody](t, h.searchBank(t, ownerToken, bankOwnSearchRoute, bankSearchJSON{}))
	ownerSecond := h.searchBank(t, ownerToken, bankOwnSearchRoute, bankSearchJSON{Cursor: ownerFirst.NextCursor})
	borrowedCursor := h.searchBank(t, otherToken, bankOwnSearchRoute, bankSearchJSON{Cursor: ownerFirst.NextCursor})
	borrowedFolder := h.searchBank(t, otherToken, bankOwnSearchRoute, bankSearchJSON{FolderID: &folder.ID})
	randomFolder := h.searchBank(t, otherToken, bankOwnSearchRoute, bankSearchJSON{FolderID: text(randomCardID)})
	otherAll := h.searchBank(t, otherToken, bankOwnSearchRoute, bankSearchJSON{})
	refusedCursors := map[string]response{
		"a malformed cursor":           h.searchBank(t, ownerToken, bankOwnSearchRoute, bankSearchJSON{Cursor: text("not a cursor!")}),
		"a truncated cursor":           h.searchBank(t, ownerToken, bankOwnSearchRoute, bankSearchJSON{Cursor: truncatedCursor(ownerFirst.NextCursor)}),
		"a cross-bank cursor":          h.searchBank(t, ownerToken, bankSharedSearchRoute, bankSearchJSON{Cursor: ownerFirst.NextCursor}),
		"a cross-filter cursor":        h.searchBank(t, ownerToken, bankOwnSearchRoute, bankSearchJSON{Cursor: ownerFirst.NextCursor, TopicID: text(bankTopic)}),
		"a cross-folder cursor":        h.searchBank(t, ownerToken, bankOwnSearchRoute, bankSearchJSON{Cursor: ownerFirst.NextCursor, FolderID: &folder.ID}),
		"a forged invalid UTF-8 title": h.searchBank(t, ownerToken, bankOwnSearchRoute, bankSearchJSON{Cursor: forgedOwnCursor([]byte{'t', 0xff, 0xfe})}),
		"a forged NUL in the title":    h.searchBank(t, ownerToken, bankOwnSearchRoute, bankSearchJSON{Cursor: forgedOwnCursor([]byte("task\x0001"))}),
		"a forged overlong title": h.searchBank(t, ownerToken, bankOwnSearchRoute,
			bankSearchJSON{Cursor: forgedOwnCursor([]byte(strings.Repeat("a", domain.LibraryTitleNormalisedBytes+1)))}),
	}
	forgedValid := h.searchBank(t, ownerToken, bankOwnSearchRoute, bankSearchJSON{Cursor: forgedOwnCursor([]byte("a"))})

	if ownerFirst.NextCursor == nil || ownerFirst.Total != int64(len(owned)) || !slices.Equal(ownIDsOf(ownerFirst), owned[:domain.BankSearchPage]) {
		t.Fatalf("the owner's first page answered %d items, total %d", len(ownerFirst.Items), ownerFirst.Total)
	}
	h.mustAnswer(t, ownerSecond, http.StatusOK)
	if page := decodeLibrary[bankOwnPageBody](t, ownerSecond); !slices.Equal(ownIDsOf(page), owned[domain.BankSearchPage:]) || page.NextCursor != nil {
		t.Fatalf("the owner's second page answered %v", ownIDsOf(page))
	}
	h.mustAnswer(t, borrowedCursor, http.StatusOK)
	if page := decodeLibrary[bankOwnPageBody](t, borrowedCursor); !slices.Equal(ownIDsOf(page), []string{foreign.ID}) || page.Total != 1 {
		t.Fatalf("another tutor's cursor answered %v", ownIDsOf(page))
	}
	if borrowedFolder.status != http.StatusNotFound || refusal(t, borrowedFolder) != refusal(t, randomFolder) {
		t.Fatalf("another tutor's folder answered %s", describe(borrowedFolder))
	}
	h.mustAnswer(t, otherAll, http.StatusOK)
	if page := decodeLibrary[bankOwnPageBody](t, otherAll); !slices.Equal(ownIDsOf(page), []string{foreign.ID}) {
		t.Fatalf("another tutor's search answered %v", ownIDsOf(page))
	}
	for name, answer := range refusedCursors {
		if path, field := fieldOf(t, answer); path != "body.cursor" || field != "invalid" {
			t.Errorf("%s answered %s at %s", name, field, path)
		}
	}
	h.mustAnswer(t, forgedValid, http.StatusOK)
}

func TestSharedBankResponsesCarryNoKeys(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	task := h.listedSharedTask(t, 69, 1, bankExamLinePlace, sharedQuestionBlocks(69)...)

	search := h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{})
	read := h.sharedBankTaskAnswer(t, token, task)
	solution := h.sharedBankSolution(t, token, task)
	check := h.checkSharedBankTask(t, token, task, bankCheckJSON{BlockID: blockID(69, 1), OptionIDs: textList(optionID(69, 1))})
	own := h.searchBank(t, token, bankOwnSearchRoute, bankSearchJSON{})

	for name, answer := range map[string]response{
		"search": search, "read": read, "solution": solution, "check": check, "own search": own,
	} {
		if answer.headers.Get("Cache-Control") != "no-store" || answer.headers.Get("Referrer-Policy") != "no-referrer" {
			t.Errorf("the %s answered Cache-Control %q and Referrer-Policy %q", name, answer.headers.Get("Cache-Control"),
				answer.headers.Get("Referrer-Policy"))
		}
	}
	h.mustAnswer(t, search, http.StatusOK)
	h.mustAnswer(t, read, http.StatusOK)
	items := sharedSearchTasks(t, search)
	if len(items) != 1 {
		t.Fatalf("the search answered %d tasks", len(items))
	}
	for name, raw := range map[string]json.RawMessage{"search": items[0], "read": json.RawMessage(read.body)} {
		keys := sharedBlockKeys(t, raw)
		for _, forbidden := range forbiddenSharedKeys {
			if slices.Contains(keys, forbidden) {
				t.Errorf("the %s carries the key %q", name, forbidden)
			}
		}
		if !slices.Contains(keys, "prompt") || !slices.Contains(keys, "options") {
			t.Errorf("the %s lost its prompts or options: %v", name, keys)
		}
	}
	body := decodeLibrary[bankSharedTaskBody](t, read)
	if body.Bank != "shared" || body.ID != task || len(body.Blocks) != 7 || body.Exam == nil || body.Exam.Name != "Final exam" || body.SourceName == "" {
		t.Fatalf("the read answered %+v", body)
	}
	h.mustAnswer(t, solution, http.StatusOK)
	keys := decodeLibrary[bankSolutionBody](t, solution).Blocks
	if len(keys) != 7 || keys[1].Options == nil || !(*keys[1].Options)[0].Correct || (*keys[1].Options)[1].Correct || keys[2].Scoring == nil ||
		keys[3].AcceptedAnswers == nil || keys[3].Explanation == nil || keys[4].Value == nil || keys[4].Tolerance == nil {
		t.Fatalf("the solution answered %+v", keys)
	}
}

func TestBankCheckScoresWithoutStoring(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	task := h.listedSharedTask(t, 70, 1, bankPlainPlace, sharedQuestionBlocks(70)...)
	before := h.storedWorkRows(t)
	cases := []struct {
		name string
		body bankCheckJSON
		want string
	}{
		{"the right single choice", bankCheckJSON{BlockID: blockID(70, 1), OptionIDs: textList(optionID(70, 1))}, "correct"},
		{"the wrong single choice", bankCheckJSON{BlockID: blockID(70, 1), OptionIDs: textList(optionID(70, 2))}, "incorrect"},
		{"every right multiple choice", bankCheckJSON{BlockID: blockID(70, 2), OptionIDs: textList(optionID(70, 3), optionID(70, 4))}, "correct"},
		{"a partly right multiple choice", bankCheckJSON{BlockID: blockID(70, 2), OptionIDs: textList(optionID(70, 3))}, "incorrect"},
		{"a normalised short text", bankCheckJSON{BlockID: blockID(70, 3), Text: text("  КОШКА ")}, "correct"},
		{"a wrong short text", bankCheckJSON{BlockID: blockID(70, 3), Text: text("собака")}, "incorrect"},
		{"a number within the tolerance", bankCheckJSON{BlockID: blockID(70, 4), Text: text("3,45")}, "correct"},
		{"a number outside the tolerance", bankCheckJSON{BlockID: blockID(70, 4), Text: text("4")}, "incorrect"},
	}
	refusals := []struct {
		name  string
		body  bankCheckJSON
		path  string
		field string
	}{
		{"a long text block", bankCheckJSON{BlockID: blockID(70, 5), Text: text("Because")}, "body.block_id", "invalid"},
		{"a file block", bankCheckJSON{BlockID: blockID(70, 6), OptionIDs: noOptions()}, "body.block_id", "invalid"},
		{"an instruction block", bankCheckJSON{BlockID: blockID(70, 9), Text: text("Read")}, "body.block_id", "invalid"},
		{"a choice without options", bankCheckJSON{BlockID: blockID(70, 1)}, "body.option_ids", "required"},
		{"a choice with text", bankCheckJSON{BlockID: blockID(70, 1), OptionIDs: noOptions(), Text: text("Paris")}, "body.text", "not_allowed"},
		{"a short text without text", bankCheckJSON{BlockID: blockID(70, 3)}, "body.text", "required"},
		{"a short number with options", bankCheckJSON{BlockID: blockID(70, 4), Text: text("3.5"), OptionIDs: noOptions()}, "body.option_ids", "not_allowed"},
		{"a text past 500 code points", bankCheckJSON{BlockID: blockID(70, 3), Text: text(strings.Repeat("ё", 501))}, "body.text", "too_long"},
		{"eleven options", bankCheckJSON{BlockID: blockID(70, 2), OptionIDs: textList("a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k")}, "body.option_ids", "too_many"},
	}

	answers := make([]response, 0, len(cases))
	for _, entry := range cases {
		answers = append(answers, h.checkSharedBankTask(t, token, task, entry.body))
	}
	refused := make([]response, 0, len(refusals))
	for _, entry := range refusals {
		refused = append(refused, h.checkSharedBankTask(t, token, task, entry.body))
	}
	unknownBlock := h.checkSharedBankTask(t, token, task, bankCheckJSON{BlockID: blockID(71, 1), OptionIDs: noOptions()})

	for index, entry := range cases {
		h.mustAnswer(t, answers[index], http.StatusOK)
		if result := decodeLibrary[bankCheckResultBody](t, answers[index]); result.Result != entry.want || result.BlockID != entry.body.BlockID {
			t.Errorf("%s answered %+v", entry.name, result)
		}
	}
	for index, entry := range refusals {
		if path, field := fieldOf(t, refused[index]); path != entry.path || field != entry.field {
			t.Errorf("%s answered %s at %s", entry.name, field, path)
		}
	}
	if unknownBlock.status != http.StatusNotFound || code(t, unknownBlock) != "not_found" {
		t.Errorf("an unknown block answered %s", describe(unknownBlock))
	}
	if after := h.storedWorkRows(t); after != before {
		t.Fatalf("checks changed the stored rows from %+v to %+v", before, after)
	}
}

type storedWorkRows struct {
	submissions, answers, reviews, bankTasks, sharedTasks, references, attachments int64
	sharedUpdated                                                                  string
}

func (h *authHarness) storedWorkRows(t *testing.T) storedWorkRows {
	t.Helper()
	var rows storedWorkRows
	if err := h.database.Pool.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM submissions), (SELECT count(*) FROM answers),
    (SELECT count(*) FROM review_revisions), (SELECT count(*) FROM bank_tasks), (SELECT count(*) FROM shared_tasks),
    (SELECT count(*) FROM attachment_references), (SELECT count(*) FROM attachments),
    coalesce((SELECT max(updated_at)::text FROM shared_tasks), '')`).Scan(
		&rows.submissions, &rows.answers, &rows.reviews, &rows.bankTasks, &rows.sharedTasks, &rows.references, &rows.attachments, &rows.sharedUpdated,
	); err != nil {
		t.Fatal(err)
	}
	return rows
}

func TestBankCheckAndSolutionRateLimits(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	task := h.listedSharedTask(t, 72, 1, bankPlainPlace, sharedChoiceBlock(72))
	check := bankCheckJSON{BlockID: blockID(72, 1), OptionIDs: textList(optionID(72, 1))}
	var allowed []response
	for range domain.BankChecksPerMinute {
		allowed = append(allowed, h.checkSharedBankTask(t, token, task, check))
	}
	for range domain.BankSolutionsPerMinute {
		allowed = append(allowed, h.sharedBankSolution(t, token, task))
	}

	checkPastLimit := h.checkSharedBankTask(t, token, task, check)
	solutionPastLimit := h.sharedBankSolution(t, token, task)

	for index, answer := range allowed {
		if answer.status != http.StatusOK {
			t.Fatalf("call %d within the limits answered %s", index+1, describe(answer))
		}
	}
	for name, answer := range map[string]response{"check": checkPastLimit, "solution": solutionPastLimit} {
		if answer.status != http.StatusTooManyRequests || code(t, answer) != "rate_limited" || answer.headers.Get("Retry-After") == "" {
			t.Errorf("the %s past its limit answered %s", name, describe(answer))
		}
	}
	if h.countLogs(`"msg":"bank.rate_limited"`, `"limit":"checks"`) != 1 || h.countLogs(`"msg":"bank.rate_limited"`, `"limit":"solutions"`) != 1 {
		t.Error("the refusals were not recorded")
	}
}

func firstSharedPicture(t *testing.T, read response) bankStudentFileBody {
	t.Helper()
	body := decodeLibrary[bankSharedTaskBody](t, read)
	if len(body.Blocks) == 0 || body.Blocks[0].Images == nil || len(*body.Blocks[0].Images) == 0 {
		return bankStudentFileBody{}
	}
	return (*body.Blocks[0].Images)[0]
}

func (h *authHarness) sharedPictureURL(t *testing.T, token string, task string) string {
	t.Helper()
	read := h.sharedBankTaskAnswer(t, token, task)
	h.mustAnswer(t, read, http.StatusOK)
	picture := firstSharedPicture(t, read)
	if picture.URL == "" {
		t.Fatalf("the shared task %s showed no picture", task)
	}
	return picture.URL
}

func (h *authHarness) sharedPictureAttachmentURL(t *testing.T, token string, task string, picture string) string {
	t.Helper()
	minted, address := h.addressOf(t, token, picture, "?ref=shared_task:"+task+"&disposition=attachment")
	h.mustAnswer(t, minted, http.StatusOK)
	return address.URL
}

func TestSharedTaskPicturesAreShownAndServedWhileListed(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	h.seedBankTaxonomy(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	task, picture := sharedTaskID(73), bankImportPictureID(73)
	h.listedSharedTask(t, 73, 1, bankPlainPlace, imageQuestion(blockID(75, 1), picture))
	h.bindBankImportPicture(t, task, picture, "image-1.png")
	usageBefore := h.fileUsage(t, tutor)

	search := h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{})
	read := h.sharedBankTaskAnswer(t, token, task)
	minted, address := h.addressOf(t, token, picture, "?ref=shared_task:"+task+"&disposition=attachment")
	downloaded := h.fetch(t, address.URL, nil)
	image := firstSharedPicture(t, read)
	shown := h.fetch(t, image.URL, nil)
	usageAfter := h.fileUsage(t, tutor)

	h.mustAnswer(t, search, http.StatusOK)
	page := decodeLibrary[bankSharedPageBody](t, search)
	if len(page.Items) != 1 || page.Items[0].Blocks[0].Images == nil || (*page.Items[0].Blocks[0].Images)[0].Filename != "image-1.png" ||
		(*page.Items[0].Blocks[0].Images)[0].URL == "" {
		t.Fatalf("the search answered %+v", page)
	}
	h.mustAnswer(t, read, http.StatusOK)
	if image.Filename != "image-1.png" || !strings.Contains(image.URL, "/api/v1/files/"+picture+"?t=") {
		t.Fatalf("the read answered the picture %+v", image)
	}
	if shown.status != http.StatusOK || shown.headers.Get("Content-Disposition") != "inline" || shown.headers.Get("Referrer-Policy") != "no-referrer" {
		t.Fatalf("the shown picture answered %s", describe(shown))
	}
	h.mustAnswer(t, minted, http.StatusOK)
	if downloaded.status != http.StatusOK || !strings.Contains(downloaded.headers.Get("Content-Disposition"), `filename="image-1.png"`) ||
		downloaded.headers.Get("Referrer-Policy") != "no-referrer" {
		t.Fatalf("the downloaded picture answered %s with Content-Disposition %q", describe(downloaded), downloaded.headers.Get("Content-Disposition"))
	}
	if usageBefore != 0 || usageAfter != 0 {
		t.Fatalf("operator pictures charged the tutor %d", usageAfter)
	}
}

func TestSharedPictureRequiresPublishedBlockForMintAndServe(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	task, previous, current := sharedTaskID(73), bankImportPictureID(73), bankImportPictureID(74)
	h.listedSharedTask(t, 73, 1, bankPlainPlace, imageQuestion(blockID(75, 1), previous))
	h.bindBankImportPicture(t, task, previous, "image-1.png")
	inline := h.sharedPictureURL(t, token, task)
	download := h.sharedPictureAttachmentURL(t, token, task, previous)
	h.bindBankImportPicture(t, task, current, "image-2.png")
	h.exec2(t, `UPDATE shared_tasks SET blocks=jsonb_set(blocks,'{0,image_ids}',jsonb_build_array($2::text)) WHERE id=$1::uuid`, task, current)
	ref := "?ref=shared_task:" + task

	mintInline, _ := h.addressOf(t, token, previous, ref+"&disposition=inline")
	mintDownload, _ := h.addressOf(t, token, previous, ref+"&disposition=attachment")
	staleInline := h.fetch(t, inline, nil)
	staleDownload := h.fetch(t, download, nil)
	fresh, address := h.addressOf(t, token, current, ref+"&disposition=attachment")

	if mintInline.status != http.StatusNotFound || mintDownload.status != http.StatusNotFound || staleInline.status != http.StatusNotFound || staleDownload.status != http.StatusNotFound {
		t.Fatal("a retained reference outside the published blocks still grants access")
	}
	if fresh.status != http.StatusOK || address.URL == "" {
		t.Fatal("the replacement picture was not available")
	}
}

func TestSharedPicturePendingReplacementIsNotVisible(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	task, current, pending := sharedTaskID(73), bankImportPictureID(73), bankImportPictureID(74)
	h.listedSharedTask(t, 73, 1, bankPlainPlace, imageQuestion(blockID(75, 1), current))
	h.bindBankImportPicture(t, task, current, "image-1.png")
	inline := h.sharedPictureURL(t, token, task)
	h.bindBankImportPicture(t, task, pending, "image-2.png")

	mint, _ := h.addressOf(t, token, pending, "?ref=shared_task:"+task)
	malformed, _ := h.addressOf(t, token, pending, "?ref=invalid")
	visible := h.fetch(t, inline, nil)

	if mint.status != http.StatusNotFound || malformed.status != http.StatusNotFound {
		t.Fatal("pending picture received a download address")
	}
	if visible.status != http.StatusOK {
		t.Fatal("the current picture disappeared before replacement")
	}
}

func TestSharedTaskPicturesAreRefusedOnceUnlistedOrTakenDown(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	hidden := map[byte]domain.SharedTaskState{73: domain.SharedTaskUnlisted, 74: domain.SharedTaskTakenDown}
	addresses := map[byte][2]string{}
	for n := range hidden {
		h.listedSharedTask(t, n, int64(n), bankPlainPlace, imageQuestion(blockID(75, n), bankImportPictureID(n)))
		h.bindBankImportPicture(t, sharedTaskID(n), bankImportPictureID(n), "image-1.png")
		addresses[n] = [2]string{
			h.sharedPictureURL(t, token, sharedTaskID(n)), h.sharedPictureAttachmentURL(t, token, sharedTaskID(n), bankImportPictureID(n)),
		}
	}
	for n, state := range hidden {
		h.setSharedTaskState(t, sharedTaskID(n), state)
	}

	randomMint, _ := h.addressOf(t, token, fixtureID(76, 1), "?ref=shared_task:"+sharedTaskID(73))
	mints := map[string]response{}
	served := map[string]response{}
	for n, state := range hidden {
		mints[string(state)+" mint"], _ = h.addressOf(t, token, bankImportPictureID(n), "?ref=shared_task:"+sharedTaskID(n))
		mints[string(state)+" attachment mint"], _ = h.addressOf(t, token, bankImportPictureID(n), "?ref=shared_task:"+sharedTaskID(n)+"&disposition=attachment")
		served[string(state)+" shown address"] = h.fetch(t, addresses[n][0], nil)
		served[string(state)+" attachment address"] = h.fetch(t, addresses[n][1], nil)
	}

	for name, refused := range mints {
		if refused.status != http.StatusNotFound || refusal(t, refused) != refusal(t, randomMint) {
			t.Errorf("the %s answered %s, a random identifier %s", name, describe(refused), describe(randomMint))
		}
	}
	for name, refused := range served {
		if refused.status != http.StatusNotFound {
			t.Errorf("the %s answered %s", name, describe(refused))
		}
	}
}

func TestOnlyConfirmedActiveTutorsMintSharedTaskAddresses(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	h.seedBankTaxonomy(t)
	_, tutorToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	_, studentToken := h.signedInAs(t, domain.RoleStudent, domain.AccountActive, 3, studentEmail)
	_, unconfirmedToken := h.signedInAs(t, domain.RoleTutor, domain.AccountUnverified, 4, unconfirmedBankEmail)
	blocked, blockedToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 5, "blocked-tutor@example.org")
	task, picture := sharedTaskID(78), bankImportPictureID(78)
	h.listedSharedTask(t, 78, 1, bankPlainPlace, imageQuestion(blockID(78, 1), picture))
	h.bindBankImportPicture(t, task, picture, "image-1.png")
	if _, err := h.store.Repositories().Users.Block(t.Context(), blocked, authStart); err != nil {
		t.Fatal(err)
	}
	query := "?ref=shared_task:" + task + "&disposition=attachment"

	allowed, _ := h.addressOf(t, tutorToken, picture, query)
	random, _ := h.addressOf(t, tutorToken, fixtureID(78, 2), query)
	student, _ := h.addressOf(t, studentToken, picture, query)
	unconfirmed, _ := h.addressOf(t, unconfirmedToken, picture, query)
	blockedMint, _ := h.addressOf(t, blockedToken, picture, query)

	h.mustAnswer(t, allowed, http.StatusOK)
	if random.status != http.StatusNotFound {
		t.Fatalf("a random picture identifier answered %d, want 404", random.status)
	}
	wantRefusal := refusal(t, random)
	for name, refused := range map[string]response{"a student": student, "an unconfirmed tutor": unconfirmed} {
		if refused.status != http.StatusNotFound {
			t.Errorf("%s minting answered %d, want 404", name, refused.status)
			continue
		}
		if refusal(t, refused) != wantRefusal {
			t.Errorf("%s minting refusal differs from the refusal for a random picture identifier", name)
		}
	}
	if blockedMint.status != http.StatusForbidden || code(t, blockedMint) != "account_blocked" {
		t.Errorf("a blocked tutor minting answered %d, want 403 account_blocked", blockedMint.status)
	}
}

func TestBankSearchQueryAndPaging(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	var filler []string
	for index := range domain.BankSearchPage + 4 {
		filler = append(filler, h.listedSharedTask(t, byte(100+index), int64(100+index), bankPlainPlace, instructionBlock(blockID(77, byte(index+1)), "Прочитайте")))
	}
	equations := h.listedSharedTask(t, 80, 1, bankExamLinePlace, templateBlockJSON{
		ID: blockID(78, 1), Type: string(domain.BlockShortText), Prompt: text("Решите уравнения за 2024 год"), AcceptedAnswers: textList("секретныйключ"),
		Points: points(1),
	})
	spare := h.listedSharedTask(t, 81, 2, bankPlaceJSON{Subject: bankSubject, Section: bankSection, Topic: bankSpareTopic}, sharedChoiceBlock(81))
	h.retireBankNode(t, bankOtherTopic)
	q := func(value string) bankSearchJSON { return bankSearchJSON{Q: text(value)} }

	firstPage := decodeLibrary[bankSharedPageBody](t, h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{}))
	searches := map[string]response{
		"a word form":          h.searchBank(t, token, bankSharedSearchRoute, q("уравнение")),
		"an exact number":      h.searchBank(t, token, bankSharedSearchRoute, q("2024")),
		"another number":       h.searchBank(t, token, bankSharedSearchRoute, q("2025")),
		"a key":                h.searchBank(t, token, bankSharedSearchRoute, q("секретныйключ")),
		"a topic":              h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{TopicID: text(bankSpareTopic)}),
		"an exam part":         h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{ExamID: text(bankExam), Part: points(1)}),
		"an exam line":         h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{ExamID: text(bankExam), Line: points(5)}),
		"another line":         h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{ExamID: text(bankExam), Line: points(6)}),
		"a block type":         h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{BlockType: text("single_choice")}),
		"the second page":      h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{Cursor: firstPage.NextCursor}),
		"an empty query":       h.searchBank(t, token, bankSharedSearchRoute, q("   ")),
		"a long query":         h.searchBank(t, token, bankSharedSearchRoute, q(strings.Repeat("я", domain.BankSearchMaxQuery+1))),
		"a control character":  h.searchBank(t, token, bankSharedSearchRoute, q("уравнение\u0007")),
		"a query of no lexeme": h.searchBank(t, token, bankSharedSearchRoute, q("!!!")),
		"a part without exam":  h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{Part: points(1)}),
		"a line past 40":       h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{ExamID: text(bankExam), Line: points(41)}),
		"a retired topic":      h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{TopicID: text(bankOtherTopic)}),
		"an unknown node":      h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{SubjectID: text(randomCardID)}),
		"a topic as subject":   h.searchBank(t, token, bankSharedSearchRoute, bankSearchJSON{SubjectID: text(bankTopic)}),
	}

	all := append([]string{equations, spare}, filler...)
	if firstPage.Total != int64(len(all)) || firstPage.NextCursor == nil || !slices.Equal(sharedIDsOf(firstPage), all[:domain.BankSearchPage]) {
		t.Fatalf("the first page answered %v, total %d", sharedIDsOf(firstPage), firstPage.Total)
	}
	found := map[string][]string{
		"a word form": {equations}, "an exact number": {equations}, "another number": {}, "a key": {}, "a topic": {spare},
		"an exam part": {equations}, "an exam line": {equations}, "another line": {}, "a block type": {spare},
		"the second page": all[domain.BankSearchPage:],
	}
	for name, want := range found {
		h.mustAnswer(t, searches[name], http.StatusOK)
		page := decodeLibrary[bankSharedPageBody](t, searches[name])
		if !slices.Equal(sharedIDsOf(page), want) || (name != "the second page" && page.Total != int64(len(want))) || page.NextCursor != nil {
			t.Errorf("%s answered %v, total %d", name, sharedIDsOf(page), page.Total)
		}
	}
	refused := map[string][2]string{
		"an empty query": {"body.q", "required"}, "a long query": {"body.q", "too_long"}, "a control character": {"body.q", "invalid"},
		"a query of no lexeme": {"body.q", "required"}, "a part without exam": {"body.part", "invalid"}, "a line past 40": {"body.line", "invalid"},
	}
	for name, want := range refused {
		if path, field := fieldOf(t, searches[name]); path != want[0] || field != want[1] {
			t.Errorf("%s answered %s at %s", name, field, path)
		}
	}
	for _, name := range []string{"a retired topic", "an unknown node", "a topic as subject"} {
		if searches[name].status != http.StatusNotFound || code(t, searches[name]) != "not_found" {
			t.Errorf("%s answered %s", name, describe(searches[name]))
		}
	}
}

func TestBankExamStructures(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	tutor, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	russian, russianToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, newcomerEmail)
	h.exec(t, "UPDATE users SET language = 'ru' WHERE id = $1::uuid", russian.String())
	h.exec(t, `INSERT INTO bank_exam_structures (exam_id, subject_id, line, part, count, topic_ids, updated_at)
VALUES ($1::uuid, '`+bankSubject+`'::uuid, 5, 1, 2, ARRAY['`+bankExamTopic+`'::uuid, '`+bankTopic+`'::uuid], now()),
    ($1::uuid, '`+bankSubject+`'::uuid, 6, 2, 1, ARRAY['`+bankExamTopic+`'::uuid], now())`, bankExam)
	h.listedSharedTask(t, 82, 1, bankExamLinePlace, sharedChoiceBlock(82))
	h.listedSharedTask(t, 83, 2, bankExamLinePlace, sharedChoiceBlock(83))
	h.createSharedTask(t, sharedTaskFixture{id: sharedTaskID(84), order: 3, state: domain.SharedTaskUnlisted, place: bankExamLinePlace,
		blocks: []templateBlockJSON{sharedChoiceBlock(84)}})
	h.createBankTask(t, token, "Mine", nil, bankExamLinePlace, instructionBlock(blockID(85, 1), "Read"))
	h.createBankTask(t, russianToken, "Theirs", nil, bankExamLinePlace, instructionBlock(blockID(85, 2), "Read"))
	route := func(exam string, subject string) string {
		return bankExamStructuresRoute + "?exam_id=" + exam + "&subject_id=" + subject
	}

	english := h.libraryCall(t, token, http.MethodGet, route(bankExam, bankSubject), "")
	inRussian := h.libraryCall(t, russianToken, http.MethodGet, route(bankExam, bankSubject), "")
	missing := map[string]response{
		"an unknown exam":           h.libraryCall(t, token, http.MethodGet, route(randomCardID, bankSubject), ""),
		"a subject as the exam":     h.libraryCall(t, token, http.MethodGet, route(bankSubject, bankSubject), ""),
		"an exam with no structure": h.libraryCall(t, token, http.MethodGet, route(bankOtherExam, bankSubject), ""),
		"a subject with no lines":   h.libraryCall(t, token, http.MethodGet, route(bankExam, bankOtherSubject), ""),
		"a malformed identifier":    h.libraryCall(t, token, http.MethodGet, route("exam", bankSubject), ""),
	}

	h.mustAnswer(t, english, http.StatusOK)
	if english.headers.Get("Cache-Control") != "no-store" || english.headers.Get("Referrer-Policy") != "no-referrer" {
		t.Errorf("the structure answered Cache-Control %q and Referrer-Policy %q", english.headers.Get("Cache-Control"), english.headers.Get("Referrer-Policy"))
	}
	lines := decodeLibrary[bankExamStructureBody](t, english).Lines
	if len(lines) != 2 || lines[0].Line != 5 || lines[0].Part != 1 || lines[0].Count != 2 || lines[0].Available != 3 || lines[1].Available != 0 ||
		len(lines[0].Topics) != 2 || lines[0].Topics[0].Name != "Long answers" || lines[0].Topics[1].Name != "Equations" {
		t.Fatalf("the structure answered %+v to %s", lines, tutor)
	}
	h.mustAnswer(t, inRussian, http.StatusOK)
	if russianLines := decodeLibrary[bankExamStructureBody](t, inRussian).Lines; russianLines[0].Topics[0].Name != "Развёрнутые ответы" {
		t.Fatalf("the structure answered %+v in Russian", russianLines)
	}
	for name, answer := range missing {
		if answer.status != http.StatusNotFound || code(t, answer) != "not_found" {
			t.Errorf("%s answered %s", name, describe(answer))
		}
	}
}

func TestSharedBankFiltersOnlyListPublishedCombinations(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	place := bankExamLinePlace
	h.listedSharedTask(t, 82, 1, place, sharedChoiceBlock(82))
	h.listedSharedTask(t, 83, 2, place, sharedChoiceBlock(83))
	place.Line = points(6)
	h.createSharedTask(t, sharedTaskFixture{id: sharedTaskID(84), order: 3, state: domain.SharedTaskUnlisted, place: place, blocks: []templateBlockJSON{sharedChoiceBlock(84)}})
	h.createBankTask(t, token, "Mine", nil, place, instructionBlock(blockID(85, 1), "Read"))
	place.Topic = bankSpareTopic
	place.Line = points(7)
	h.listedSharedTask(t, 86, 4, place, sharedChoiceBlock(86))
	h.retireBankNode(t, bankSpareTopic)

	result := h.libraryCall(t, token, http.MethodGet, bankNodesRoute, "")

	h.mustAnswer(t, result, http.StatusOK)
	type filter struct {
		Exam string `json:"exam_id"`
		Part int32  `json:"part"`
		Line int32  `json:"line"`
	}
	body := decodeLibrary[struct {
		Nodes []struct {
			ID      string   `json:"id"`
			Filters []filter `json:"shared_filters"`
		} `json:"nodes"`
	}](t, result)
	seen := false
	for _, node := range body.Nodes {
		if node.ID == bankSubject {
			seen = true
			if !slices.Equal(node.Filters, []filter{{Exam: bankExam, Part: 1, Line: 5}}) {
				t.Fatalf("unexpected shared combinations: %+v", node.Filters)
			}
		} else if len(node.Filters) > 0 {
			t.Fatal("filters on unrelated node")
		}
	}
	if !seen {
		t.Fatal("missing subject")
	}
}

func TestSharedBankCollectionPaging(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	h.seedBankTaxonomy(t)
	_, token := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	var originals []string
	for n := range domain.BankSearchPage + 2 {
		id := sharedTaskID(byte(n + 1))
		prefix := "fipi-bank-"
		switch n {
		case 0:
			prefix = "old-"
		case 1:
			prefix = "ovc-model-"
		case 2:
			prefix = "fipi-demo-"
		}
		h.createSharedTask(t, sharedTaskFixture{id: id, order: int64(n + 1), state: domain.SharedTaskListed, sourceKey: prefix + id, source: "OVC and FIPI", place: bankPlainPlace, blocks: []templateBlockJSON{sharedChoiceBlock(byte(n + 1))}})
		if n >= 2 {
			originals = append(originals, id)
		}
	}
	h.createSharedTask(t, sharedTaskFixture{
		id: sharedTaskID(80), order: 80, state: domain.SharedTaskUnlisted,
		sourceKey: "fipi-bank-hidden", place: bankPlainPlace, blocks: []templateBlockJSON{sharedChoiceBlock(80)},
	})
	search := func(body bankSearchJSON) response { return h.searchBank(t, token, bankSharedSearchRoute, body) }

	firstAnswer := search(bankSearchJSON{First: text("fipi")})
	first := decodeLibrary[bankSharedPageBody](t, firstAnswer)
	lastAnswer := search(bankSearchJSON{First: text("fipi"), Cursor: first.NextCursor})
	authorFirst := search(bankSearchJSON{First: text("ovc")})
	collections := map[string]response{}
	for _, key := range []string{"fipi", "ovc", "pending"} {
		collections[key] = search(bankSearchJSON{Collection: text(key)})
	}
	invalidPriority := text("")
	if first.NextCursor != nil {
		payload, err := base64.RawURLEncoding.DecodeString(*first.NextCursor)
		const priorityIndex = 1 + sha256.Size + 16
		if err == nil && len(payload) > priorityIndex {
			payload[priorityIndex] = '3'
			invalidPriority = text(base64.RawURLEncoding.EncodeToString(payload))
		}
	}
	refused := []response{
		search(bankSearchJSON{First: text("ovc"), Cursor: first.NextCursor}),
		search(bankSearchJSON{First: text("fipi"), Collection: text("ovc"), Cursor: first.NextCursor}),
		search(bankSearchJSON{First: text("fipi"), Cursor: invalidPriority}),
		search(bankSearchJSON{Collection: text("other")}),
		search(bankSearchJSON{First: text("pending")}),
	}

	h.mustAnswer(t, firstAnswer, http.StatusOK)
	h.mustAnswer(t, lastAnswer, http.StatusOK)
	h.mustAnswer(t, authorFirst, http.StatusOK)
	if first.NextCursor == nil || !slices.Equal(sharedIDsOf(first), originals) {
		t.Fatal("wrong first collection")
	}
	last := decodeLibrary[bankSharedPageBody](t, lastAnswer)
	if last.NextCursor != nil || !slices.Equal(sharedIDsOf(last), []string{sharedTaskID(2), sharedTaskID(1)}) {
		t.Fatal("lost collection boundary")
	}
	if ids := sharedIDsOf(decodeLibrary[bankSharedPageBody](t, authorFirst)); len(ids) == 0 || ids[0] != sharedTaskID(2) {
		t.Fatal("author priority")
	}
	for collection, want := range map[string][]string{"fipi": originals, "ovc": {sharedTaskID(2)}, "pending": {sharedTaskID(1)}} {
		h.mustAnswer(t, collections[collection], http.StatusOK)
		got := decodeLibrary[bankSharedPageBody](t, collections[collection])
		if got.Total != int64(len(want)) || !slices.Equal(sharedIDsOf(got), want) {
			t.Errorf("incorrect collection %s", collection)
		}
	}
	for _, bad := range refused {
		h.mustAnswer(t, bad, http.StatusUnprocessableEntity)
	}
}
