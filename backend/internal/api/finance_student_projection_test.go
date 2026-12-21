package api_test

import (
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/api"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
)

func TestStudentChargeShowsOnlyOwnAttendanceAndIndividualReason(t *testing.T) {
	t.Parallel()
	for _, kind := range []string{"individual", "group"} {
		t.Run(kind, func(t *testing.T) {
			t.Parallel()
			h := newAuthHarness(t)
			h.at(t, firstLessonStart.Add(-time.Minute))
			p := h.activeStudentInAGroup(t)
			var lesson string
			if kind == "group" {
				other := h.linkedForChat(t, p.tutorToken, 10)
				h.changeGroupMembers(t, p.tutorToken, p.group.ID, []string{other.card}, nil)
				h.exec(t, "UPDATE groups SET default_price=35000 WHERE id=$1::uuid", p.group.ID)
				lesson = h.scheduled(t, p.tutorToken, groupLessonFor(p.group.ID, firstLessonDate, firstLessonLocal)).Lessons[0].ID
			} else {
				h.setChargePrice(t, p.card.ID)
				lesson = h.lessonAt(t, p.tutorToken, p.card.ID, firstLessonDate, firstLessonLocal)
			}
			h.joined(t, p.tutorToken, lesson)
			h.mustAnswer(t, h.putAttendance(t, p.tutorToken, lesson, p.card.ID, "absence", domain.AttendanceAbsentCharged), http.StatusOK)
			h.mustAnswer(t, h.endCall(t, p.tutorToken, lesson), http.StatusOK)
			h.tick(t)

			answer := h.studentHistory(t, p, "")

			history := decodeInto[schemas.StudentFinance](t, answer)
			if len(history.Entries) != 1 || history.Balance != -35000 {
				t.Fatal("expected a single charge")
			}
			e := history.Entries[0]
			if e.Kind != "charge" || e.Amount != -35000 || e.Price == nil || *e.Price != 35000 || e.StartsAt == nil || !e.StartsAt.Equal(firstLessonStart) || e.LessonTitle == nil || *e.LessonTitle != lessonTitle || e.Group == nil || *e.Group != (kind == "group") || e.Attendance == nil || *e.Attendance != domain.AttendanceAbsentCharged {
				t.Fatal("incorrect charge or attendance")
			}
			if kind == "group" && e.Reason != nil || kind == "individual" && (e.Reason == nil || *e.Reason != "illness") {
				t.Fatal("incorrect absence reason disclosure")
			}
		})
	}
}

func TestStudentGroupFineShowsOnlySignedAmount(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	lesson := h.scheduled(t, p.tutorToken, groupLessonFor(p.group.ID, firstLessonDate, firstLessonLocal)).Lessons[0]
	h.advance(t, time.Minute)
	h.cancelledThis(t, p.tutorToken, lesson)
	fine := manualFine(lesson.ID, p.card.ID).post(t, h, p.tutorToken, "fine")

	answer := h.studentHistory(t, p, "")

	history := decodeInto[schemas.StudentFinance](t, answer)
	if len(history.Entries) != 1 || history.Balance != -fine.Amount || !strings.Contains(answer.body, `"attendance":null`) || !strings.Contains(answer.body, `"reason":null`) {
		t.Fatal("wrong group fine visibility")
	}
	e := history.Entries[0]
	if e.Kind != "fine" || e.ID != fine.ID || e.Amount != history.Balance || e.Note != nil || e.LessonTitle != nil || e.StartsAt != nil || e.Price != nil || e.Group != nil {
		t.Fatal("unexpected group fine details")
	}
}

func TestStudentSeesConfirmedPaymentWithSourceMark(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	paid := h.marksForPurge(t, p)

	answer := h.studentHistory(t, p, "")

	history := decodeInto[schemas.StudentFinance](t, answer)
	if len(history.Entries) != 1 || history.Balance != paid.Amount {
		t.Fatal("confirmed amount missing")
	}
	entry := history.Entries[0]
	if entry.Kind != "payment" || entry.Amount != paid.Amount || entry.MarkID == nil || *entry.MarkID != paid.ID || entry.Note != nil || entry.Receipt != nil {
		t.Fatal("wrong source mark or private payment details")
	}
}

func TestTutorFiltersPaymentMarksAfterRelationshipEnds(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	paid := h.marksForPurge(t, p)
	h.mustAnswer(t, h.endAsTutor(t, p.tutorToken, p.card.ID), http.StatusOK)
	path := financeRoot + "students/" + p.card.ID + "/marks"
	for _, state := range []domain.PaymentMarkState{"", domain.PaymentPending, domain.PaymentConfirmed, domain.PaymentRejected} {
		query := ""
		if state != "" {
			query = "?state=" + string(state)
		}

		answer := h.send(t, http.MethodGet, path+query, "", jsonCall(p.tutorToken))

		marks := decodeInto[schemas.PaymentMarks](t, answer).Marks
		if state == "" && len(marks) != 3 || state != "" && len(marks) != 1 {
			t.Fatal("incorrect state filter")
		}
		for i, m := range marks {
			if state != "" && m.State != state || m.State == domain.PaymentConfirmed && (m.ID != paid.ID || m.PaymentEntryID == nil) || i > 0 && (m.CreatedAt.After(marks[i-1].CreatedAt) || m.CreatedAt.Equal(marks[i-1].CreatedAt) && m.ID >= marks[i-1].ID) {
				t.Fatal("wrong mark or order")
			}
		}
	}
}

type financeContractNode struct {
	Type       json.RawMessage                `json:"type"`
	Required   []string                       `json:"required"`
	Ref        string                         `json:"$ref"`
	Properties map[string]financeContractNode `json:"properties"`
	Items      *financeContractNode           `json:"items"`
	AnyOf      []financeContractNode          `json:"anyOf"`
	OneOf      []financeContractNode          `json:"oneOf"`
	AllOf      []financeContractNode          `json:"allOf"`
}

func TestStudentFinanceSchemaExcludesPrivateFields(t *testing.T) {
	t.Parallel()
	allowed := map[string]string{
		"StudentFinanceTutors": "tutors",
		"StudentFinanceTutor":  "tutor_id relationship_id balance",
		"StudentFinance":       "relationship_id balance entries next_cursor marks",
		"StudentFinanceEntry":  "id kind created_at amount lesson_title starts_at group price attendance reason note mark_id reversed_entry_id receipt",
		"PaymentMark":          "id paid_on amount note state reject_reason decided_at created_at payment_entry_id receipt",
		"PaymentMarkCreate":    "amount paid_on note receipt_upload_id",
		"FinanceReceipt":       "attachment_id address expires_at",
	}
	var document struct {
		Components struct {
			Schemas map[string]financeContractNode `json:"schemas"`
		} `json:"components"`
	}

	encoded, err := api.OpenAPIDocument()

	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(encoded, &document); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"LessonView", "LessonDetail"} {
		schema := document.Components.Schemas[name]
		var kinds []string
		if err := json.Unmarshal(schema.Properties["private_note"].Type, &kinds); err != nil {
			t.Fatalf("%s.private_note type: %v", name, err)
		}
		slices.Sort(kinds)
		if !slices.Contains(schema.Required, "private_note") || !slices.Equal(kinds, []string{"null", "string"}) {
			t.Errorf("%s.private_note must be a required nullable string", name)
		}
	}
	seen := map[string]bool{}
	var walk func(string, financeContractNode, bool)
	walk = func(name string, node financeContractNode, finance bool) {
		if node.Ref != "" {
			target := strings.TrimPrefix(node.Ref, "#/components/schemas/")
			if !seen[target] {
				seen[target] = true
				schema, found := document.Components.Schemas[target]
				if !found {
					t.Fatalf("missing schema %s", target)
				}
				walk(target, schema, finance)
			}
		}
		for field, child := range node.Properties {
			if finance {
				if !slices.Contains(strings.Fields(allowed[name]), field) {
					t.Errorf("unapproved finance field %s.%s", name, field)
				}
			} else {
				switch field {
				case "private_note":
					if name != "LessonView" && name != "LessonDetail" {
						t.Errorf("unexpected field %s.%s", name, field)
					}
				case "price_override", "free", "default_price", "attendance", "handled_price", "handled_free", "participant_relationship_id", "participants", "income", "tutor_note", "ledger_id", "note_visible":
					t.Errorf("unexpected field %s.%s", name, field)
				}
			}
			walk(name+"."+field, child, finance)
		}
		if node.Items != nil {
			walk(name, *node.Items, finance)
		}
		for _, group := range [][]financeContractNode{node.AnyOf, node.OneOf, node.AllOf} {
			for _, child := range group {
				walk(name, child, finance)
			}
		}
	}
	for _, name := range []string{"StudentFinanceTutors", "StudentFinance", "PaymentMarkCreate", "LessonView", "LessonDetail", "CalendarItem", "StudentHome"} {
		_, finance := allowed[name]
		walk(name, financeContractNode{Ref: "#/components/schemas/" + name}, finance)
	}
	for name := range allowed {
		if !seen[name] {
			t.Errorf("unvisited student schema %s", name)
		}
	}
}

func TestStudentMarksIncludeEveryStateByPaymentDate(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	p := h.activeStudentInAGroup(t)
	paid := h.marksForPurge(t, p)
	start := len(h.logs.String())

	answer := h.studentHistory(t, p, "?from="+paid.PaidOn+"&to="+paid.PaidOn)

	history := decodeInto[schemas.StudentFinance](t, answer)
	if history.Balance != paid.Amount || len(history.Entries) != 0 || len(history.Marks) != 3 {
		t.Fatal("mark date affected entry filtering or total")
	}
	seen := map[domain.PaymentMarkState]bool{}
	for _, m := range history.Marks {
		if seen[m.State] || m.Receipt != nil || m.Note == nil || *m.Note != "Private payment details" {
			t.Fatal("unexpected payment mark state or detail")
		}
		seen[m.State] = true
		switch m.State {
		case domain.PaymentConfirmed:
			if m.ID != paid.ID || m.PaymentEntryID == nil {
				t.Fatal("confirmed mark missing linked entry")
			}
		case domain.PaymentPending:
			if m.DecidedAt != nil || m.PaymentEntryID != nil {
				t.Fatal("pending mark carries a decision")
			}
		case domain.PaymentRejected:
			if m.RejectReason == nil || *m.RejectReason != "Private rejection reason" {
				t.Fatal("missing rejection reason")
			}
		default:
			t.Fatal("unknown mark state")
		}
	}
	for _, secret := range []string{"Private payment details", "Private rejection reason", "8673951", paid.PaidOn} {
		if strings.Contains(h.logs.String()[start:], secret) {
			t.Fatal("mark read exposed private data in logs")
		}
	}
}
