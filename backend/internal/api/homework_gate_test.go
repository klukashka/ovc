package api_test

import (
	"fmt"
	"net/http"
	"testing"

	"ovc/backend/internal/domain"
)

func (h *authHarness) confirmHomeworkStudent(t *testing.T, token string) {
	t.Helper()
	h.tick(t)
	confirmation := latestToken(t, h.mailTo(t, newcomerEmail), confirmSubject)
	h.mustAnswer(t, h.verify(t, fmt.Sprintf(`{"token":%q}`, confirmation), token), http.StatusOK)
}

func TestIssuingToAProvisionalLinkSignalsOnlyTheTutor(t *testing.T) {
	t.Parallel()
	testDirectIssueDelivery(t, false)
}

func TestIssuingAfterConfirmationSignalsTheStudent(t *testing.T) {
	t.Parallel()
	testDirectIssueDelivery(t, true)
}

func testDirectIssueDelivery(t *testing.T, confirmed bool) {
	t.Helper()
	for _, linked := range []bool{false, true} {
		t.Run(fmt.Sprintf("lesson_%t", linked), func(t *testing.T) {
			t.Parallel()
			h := newLiveHarness(t, liveTuning{}).authHarness
			parties := h.issueParties(t)
			card, student := h.squat(t, parties.tutorToken, newcomerEmail, newcomerEmail)
			token := accessToken(t, h.login(t, newcomerEmail, newcomerPassword))
			if confirmed {
				h.confirmHomeworkStudent(t, token)
			}
			var lesson *string
			visible := ""
			if linked {
				visible = h.lessonWith(t, parties.tutorToken, card.ID)
				lesson = &visible
			}
			socket := h.connect(t, token)
			h.entityChanged(t, []domain.UserID{student}, 0x98)
			for {
				frame, closed := socket.next(t)
				if closed != 0 {
					t.Fatalf("student socket closed during setup with %d", closed)
				}
				if frame.Type == domain.FrameEntityChanged && sentinelPayload(t, frame, domain.EntityID{0x98}) {
					break
				}
			}
			frames := h.recordFrames(t)
			body := issueJSONWith(parties.template.ID, toCard(card.ID), lesson, nil, "after_check")

			issue := h.issued(t, parties.tutorToken, body)

			sent := frames.settle(t, h)
			h.entityChanged(t, []domain.UserID{student}, 0x99)
			rows := h.submissionsOf(t, issue.ID)
			if len(rows) != 1 || rows[0].student != student.String() {
				t.Fatalf("issued submissions: %+v", rows)
			}
			submission := rows[0].id
			tutorFrames := homeworkFramesTo(sent, parties.tutor)
			issued := onlyFrame(t, framesOfKind(tutorFrames, domain.EntityIssue), "the tutor's issue")
			if issued.id != issue.ID || issued.lessons != visible || !hasFrame(sent, parties.tutor, domain.EntitySubmission, submission) {
				t.Fatalf("tutor received %+v", tutorFrames)
			}
			if confirmed {
				delivered := onlyFrame(t, homeworkFramesTo(sent, student), "the student's submission")
				expectStudentHomeworkFrames(t, sent, student, visible)
				received := socket.expect(t, domain.FrameEntityChanged)
				if delivered.id != submission || string(received.Payload) != delivered.payload {
					t.Fatalf("student received %s, expected %+v", received.Payload, delivered)
				}
			} else if got := framesTo(sent, student); len(got) != 0 {
				t.Fatalf("provisional student received %+v", got)
			}
			if next := socket.expect(t, domain.FrameEntityChanged); !sentinelPayload(t, next, domain.EntityID{0x99}) {
				t.Fatalf("unexpected frame before the sentinel: %s", next.Payload)
			}
		})
	}
}

func TestAProvisionalLinkMakesTheQueuedIssueEmailObsolete(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	parties := h.issueParties(t)
	card := h.linkedCard(t, parties.tutor, 10, domain.RelationshipActive)
	h.issued(t, parties.tutorToken, issueJSON(parties.template.ID, toCard(card)))
	h.setRelationshipState(t, card, domain.RelationshipProvisional)

	h.tick(t)

	if h.outboxOf(t, domain.EventIssueCreated, "done:obsolete") != 1 || h.homeworkEmailsTo(t, memberEmail(10)) != 0 || h.homeworkEmailSlots(t, domain.UserID{10}) != 0 {
		t.Fatal("the worker did not discard the hidden assignment before reserving an email slot")
	}
}

func TestRemovingAProvisionalLinkSendsTheStudentNoSubmissionFrame(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	tutor, token, card, student := provisionalLink(t, h)
	_, submission := h.issueFileWork(t, token, card.ID)
	frames := h.recordFrames(t)

	removed := h.removeStudent(t, token, card.ID)

	h.mustAnswer(t, removed, http.StatusOK)
	sent := frames.settle(t, h)
	if !hasFrame(sent, tutor, domain.EntitySubmission, submission) || len(homeworkFramesTo(sent, student)) != 0 {
		t.Fatalf("unexpected submission recipients: %+v", sent)
	}
}

func TestAnUnverifiedStudentGetsNoHomeworkOfAProvisionalLink(t *testing.T) {
	t.Parallel()
	for _, confirmed := range []bool{false, true} {
		t.Run(fmt.Sprintf("confirmed_%t", confirmed), func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			_, tutor, card, student := provisionalLink(t, h)
			restore := h.beginHistoricalHomework(t, student, card.ID)
			earlier := accessToken(t, h.login(t, newcomerEmail, newcomerPassword))
			checked := h.submittedByCard(t, tutor, card.ID, earlier, domain.AnswerPolicyNever)
			h.reviewSaved(t, tutor, checked, reviewJSON(t, 1, 0, saveID(2), "Checked", fullyScored("Good")...))
			h.published(t, tutor, checked, domain.ReviewCheck, 1)
			withdrawn, _ := h.issueFileWork(t, tutor, card.ID)
			h.mustAnswer(t, h.withdrawIssue(t, tutor, withdrawn), http.StatusOK)
			restore()
			token := accessToken(t, h.login(t, newcomerEmail, newcomerPassword))
			_, work := h.issueWork(t, tutor, toCard(card.ID), "Existing work", string(domain.AnswerPolicyNever), nil, workBlocks()...)
			submission := work[0].id
			if confirmed {
				h.confirmHomeworkStudent(t, token)
			}
			body := answersJSON(t, 1, saveID(1), typedAnswer(workQuestion(5), "My answer"))

			home := h.home(t, token, "")
			list := h.assignmentsAnswer(t, token, nil)
			read := h.submissionAnswer(t, token, submission)
			saved := h.saveAnswers(t, token, submission, body)

			todo := decodedAs[homeTodo](t, home["todo"])
			recent := decodedAs[[]assignmentItemBody](t, home["recently_checked"])
			updates := eventsNamed(decodedAs[[]notificationItem](t, home["recent_updates"]), string(domain.NotificationIssueWithdrawn))
			if !confirmed {
				for _, answer := range []response{list, read, saved} {
					assertRefused(t, "hidden homework", answer, http.StatusForbidden, "email_not_verified")
				}
				if todo.Count != 0 || len(todo.Items) != 0 || len(recent) != 0 || len(updates) != 0 || h.submissionField(t, submission, "status") != "not_started" {
					t.Fatal("hidden work appeared on Home or accepted an answer")
				}
				return
			}
			for _, answer := range []response{list, read, saved} {
				h.mustAnswer(t, answer, http.StatusOK)
			}
			page := decodeLibrary[assignmentPageBody](t, list)
			if len(recent) != 1 || recent[0].SubmissionID != checked {
				t.Fatalf("prior checked work missing from Home: %+v", recent)
			}
			if len(page.Items) != 1 || page.Items[0].SubmissionID != submission || todo.Count != 1 || len(todo.Items) != 1 || todo.Items[0].SubmissionID != submission {
				t.Fatalf("wrong work after activation: page=%+v todo=%+v", page, todo)
			}
			if len(updates) != 1 || h.submissionField(t, submission, "status") != "draft" {
				t.Fatal("confirmation did not restore the assignment, write access and the prior withdrawal")
			}
		})
	}
}
