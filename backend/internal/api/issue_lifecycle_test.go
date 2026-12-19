package api_test

import (
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/testdb"
)

const endRelationship = "UPDATE relationships SET state = 'ended', ended_at = now(), ended_by = 'tutor' WHERE id = $1::uuid"

func TestIssueRacesEnding(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	parties := h.issueParties(t)
	members := h.activeCards(t, parties.tutor, 10, 2)
	group := h.newGroup(t, parties.tutorToken, "Evening club", members)
	single := h.linkedCard(t, parties.tutor, 12, domain.RelationshipActive)

	releaseMember := h.holdRowThen(t, "SELECT "+lockedRowPosition+" FROM relationships WHERE id = $1::uuid FOR UPDATE", members[1], endRelationship)
	toGroup := h.sendInBackground(http.MethodPost, issuesRoute, issueJSON(parties.template.ID, toGroup(group.ID)), jsonCall(parties.tutorToken))
	h.waitForLockWaiters(t, 1)
	releaseMember()
	groupAnswer := awaitAnswer(t, toGroup)
	releaseSingle := h.holdRowThen(t, "SELECT "+lockedRowPosition+" FROM relationships WHERE id = $1::uuid FOR UPDATE", single, endRelationship)
	toSingle := h.sendInBackground(http.MethodPost, issuesRoute, issueJSON(parties.template.ID, toCard(single)), jsonCall(parties.tutorToken))
	h.waitForLockWaiters(t, 1)
	releaseSingle()
	singleAnswer := awaitAnswer(t, toSingle)

	h.mustAnswer(t, groupAnswer, http.StatusCreated)
	stored := h.submissionsOf(t, decodeLibrary[issueItemBody](t, groupAnswer).ID)
	if len(stored) != 1 || stored[0].student != (domain.UserID{10}).String() {
		t.Fatalf("the group issue created submissions %+v", stored)
	}
	if singleAnswer.status != http.StatusConflict || code(t, singleAnswer) != "relationship_not_active" {
		t.Fatalf("issuing to a card ended meanwhile answered %s", describe(singleAnswer))
	}
	if count := h.countRows(t, "SELECT count(id) FROM submissions WHERE relationship_id = $1::uuid", single); count != 0 {
		t.Fatalf("the ended card got %d submissions", count)
	}
}

func requireWithdrawalSignalCount(t *testing.T, frames []sentFrame, want int) {
	t.Helper()
	count := 0
	for _, frame := range frames {
		if frame.kind == string(domain.FrameNotificationNew) {
			count++
		}
	}
	if count != want {
		t.Fatalf("got %d notification signals across all recipients, want %d", count, want)
	}
}

func (h *authHarness) withdrawalNotificationID(t *testing.T, issue string, user domain.UserID) string {
	t.Helper()
	var id string
	err := h.database.Pool.QueryRow(t.Context(), `SELECT n.id::text FROM notifications n
 JOIN submissions s ON s.id = n.subject_id AND s.relationship_id = n.relationship_id
 WHERE s.issue_id = $1::uuid AND s.student_id = $2::uuid AND n.user_id = s.student_id
 AND n.student_id = s.student_id AND n.tutor_id = s.tutor_id AND n.event = 'issue.withdrawn'`, issue, user.String()).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func TestWithdrawalBatchesNotificationsForTwentyStudents(t *testing.T) {
	h := newAuthHarness(t)
	parties := h.issueParties(t)
	cards := h.activeCards(t, parties.tutor, 10, 20)
	group := h.newGroup(t, parties.tutorToken, "Evening club", cards)
	issue := h.issued(t, parties.tutorToken, issueJSON(parties.template.ID, toGroup(group.ID)))
	log := h.recordFrames(t)
	window := testdb.WatchStatements(t, h.database)

	answer := h.withdrawIssue(t, parties.tutorToken, issue.ID)
	executed := window.Executed(t)
	frames := log.settle(t, h)

	h.mustAnswer(t, answer, http.StatusOK)
	var inserts, batches, singles int64
	for _, statement := range executed {
		switch {
		case strings.Contains(statement.Query, "INSERT INTO notifications"):
			inserts += statement.Calls
		case strings.Contains(statement.Query, "pg_notify") && strings.Contains(statement.Query, "unnest"):
			batches += statement.Calls
		case strings.Contains(statement.Query, "pg_notify"):
			singles += statement.Calls
		}
	}
	if inserts != 1 || batches != 2 || singles != 0 {
		t.Fatalf("want one insert, one notification batch and one entity batch, got %d inserts, %d batches and %d single signals", inserts, batches, singles)
	}
	requireWithdrawalSignalCount(t, frames, 20)
	for student := byte(10); student < 30; student++ {
		user := domain.UserID{student}
		id := h.withdrawalNotificationID(t, issue.ID, user)
		if h.notificationEventRows(t, user, domain.NotificationIssueWithdrawn) != 1 || notificationFrames(frames, user) != 1 {
			t.Fatalf("expected one notification and one signal for student %d", student)
		}
		for _, frame := range framesTo(frames, user) {
			if frame.kind == string(domain.FrameNotificationNew) && frame.id != id {
				t.Fatalf("wrong notification for student %d", student)
			}
		}
	}
}

func TestWithdrawalSignalsOnlyNewNotifications(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	parties := h.issueParties(t)
	cards := h.activeCards(t, parties.tutor, 10, 2)
	group := h.newGroup(t, parties.tutorToken, "Evening club", cards)
	issue := h.issued(t, parties.tutorToken, issueJSON(parties.template.ID, toGroup(group.ID)))
	existing, fresh := domain.UserID{10}, domain.UserID{11}
	submission, ok := domain.ParseUUID[domain.SubmissionID](h.submissionsOf(t, issue.ID)[0].id)
	if !ok {
		t.Fatal("invalid submission ID")
	}
	relationship, ok := domain.ParseUUID[domain.RelationshipID](cards[0])
	if !ok {
		t.Fatal("invalid relationship ID")
	}
	inserted, err := h.store.Repositories().Notifications.Insert(t.Context(), repositories.NewNotification{
		ID: domain.NotificationID{1}, UserID: existing, StudentID: &existing, TutorID: &parties.tutor,
		Event: domain.NotificationIssueWithdrawn, SubjectID: domain.EntityID(submission), RelationshipID: &relationship,
		IdempotencyKey: domain.IssueWithdrawnKey(submission), CreatedAt: authStart,
	})
	if err != nil || !inserted {
		t.Fatalf("seed withdrawal notification: %t, %v", inserted, err)
	}
	log := h.recordFrames(t)

	answer := h.withdrawIssue(t, parties.tutorToken, issue.ID)
	frames := log.settle(t, h)

	h.mustAnswer(t, answer, http.StatusOK)
	requireWithdrawalSignalCount(t, frames, 1)
	if notificationFrames(frames, existing) != 0 || notificationFrames(frames, fresh) != 1 {
		t.Fatalf("unexpected withdrawal signals: %v", frames)
	}
	freshID := h.withdrawalNotificationID(t, issue.ID, fresh)
	for _, frame := range framesTo(frames, fresh) {
		if frame.kind == string(domain.FrameNotificationNew) && frame.id != freshID {
			t.Fatal("the sole withdrawal signal must identify the newly inserted row")
		}
	}
	for _, user := range []domain.UserID{existing, fresh} {
		if h.notificationEventRows(t, user, domain.NotificationIssueWithdrawn) != 1 {
			t.Fatal("expected one stored withdrawal per student")
		}
	}
	if h.countLogs(`"msg":"notification.created"`, `"event":"issue.withdrawn"`) != 1 {
		t.Fatal("only the newly inserted notification should be logged")
	}
}

func TestWithdrawalNotificationAndSignalRollBackTogether(t *testing.T) {
	t.Parallel()
	h := newAuthHarness(t)
	log := h.recordFrames(t)
	rollback := errors.New("roll back after sending notifications")
	student := domain.UserID{10}
	submission := domain.SubmissionID{1}
	rows := []repositories.StudentNotification{{
		ID: domain.NotificationID{1}, Student: student, Subject: domain.EntityID(submission),
		Relationship: domain.RelationshipID{2}, IdempotencyKey: domain.IssueWithdrawnKey(submission),
	}}

	err := h.store.WithTx(t.Context(), func(repos repositories.Repositories) error {
		inserted, err := repos.Notifications.InsertStudents(t.Context(), domain.UserID{1}, domain.NotificationIssueWithdrawn, authStart, rows)
		if err != nil {
			return err
		}
		if len(inserted) != 1 {
			return errors.New("expected a new notification before rollback")
		}
		if err := repos.Signals.Notifications(t.Context(), inserted); err != nil {
			return err
		}
		return rollback
	})
	frames := log.settle(t, h)

	if !errors.Is(err, rollback) {
		t.Fatalf("expected deliberate rollback, got %v", err)
	}
	requireWithdrawalSignalCount(t, frames, 0)
	if h.notificationEventRows(t, student, domain.NotificationIssueWithdrawn) != 0 || notificationFrames(frames, student) != 0 {
		t.Fatal("a rolled-back withdrawal left a notification or a signal")
	}
}

func TestWithdrawRacesReclaim(t *testing.T) {
	t.Parallel()
	reclaim := "UPDATE relationships SET state = 'reclaim_pending' WHERE id = $1::uuid"
	t.Run("reclaim first", func(t *testing.T) {
		t.Parallel()
		h := newFlowHarness(t)
		parties := h.issueParties(t)
		card := h.linkedCard(t, parties.tutor, 10, domain.RelationshipActive)
		issue := h.issued(t, parties.tutorToken, issueJSON(parties.template.ID, toCard(card)))
		frames := h.recordFrames(t)

		release := h.holdRowThen(t, "SELECT "+lockedRowPosition+" FROM relationships WHERE id = $1::uuid FOR UPDATE", card, reclaim)
		withdrawal := h.sendInBackground(http.MethodPost, issuesRoute+"/"+issue.ID+"/withdraw", "", jsonCall(parties.tutorToken))
		h.waitForLockWaiters(t, 1)
		release()
		h.mustAnswer(t, awaitAnswer(t, withdrawal), http.StatusOK)

		sent := frames.settle(t, h)
		checkStudentHomeworkFrames(t, sent, domain.UserID{10})
		if got := framesTo(sent, domain.UserID{10}); len(got) != 0 {
			t.Fatalf("the reclaimed student got frames %v", got)
		}
		if rows := h.countRows(t, "SELECT count(id) FROM notifications WHERE event = 'issue.withdrawn' AND user_id = $1::uuid", (domain.UserID{10}).String()); rows != 0 {
			t.Fatalf("the reclaimed student got %d rows", rows)
		}
	})
	t.Run("withdrawal first", func(t *testing.T) {
		t.Parallel()
		h := newFlowHarness(t)
		parties := h.issueParties(t)
		card := h.linkedCard(t, parties.tutor, 10, domain.RelationshipActive)
		issue := h.issued(t, parties.tutorToken, issueJSON(parties.template.ID, toCard(card)))
		frames := h.recordFrames(t)

		release := h.holdRow(t, "SELECT "+lockedRowPosition+" FROM issues WHERE id = $1::uuid FOR UPDATE", issue.ID)
		withdrawal := h.sendInBackground(http.MethodPost, issuesRoute+"/"+issue.ID+"/withdraw", "", jsonCall(parties.tutorToken))
		h.waitForLockWaiters(t, 1)
		reclaimed := h.execInBackground(t, reclaim, card)
		h.waitForBlockedStatements(t, 2)
		release()
		h.mustAnswer(t, awaitAnswer(t, withdrawal), http.StatusOK)
		if err := <-reclaimed; err != nil {
			t.Fatal(err)
		}

		sent := frames.settle(t, h)
		checkStudentHomeworkFrames(t, sent, domain.UserID{10})
		submission := h.submissionsOf(t, issue.ID)[0].id
		if !hasFrame(sent, domain.UserID{10}, domain.EntitySubmission, submission) || notificationFrames(sent, domain.UserID{10}) != 1 {
			t.Fatalf("the student withdrawn first got frames %v", framesTo(sent, domain.UserID{10}))
		}
		if h.storedRelationship(t, card).State != string(domain.RelationshipReclaimPending) {
			t.Fatal("the reclaim did not apply after the withdrawal")
		}
	})
}

func (h *authHarness) execInBackground(t *testing.T, statement string, key string) <-chan error {
	t.Helper()
	done := make(chan error, 1)
	go func() {
		_, err := h.database.Pool.Exec(t.Context(), statement, key)
		done <- err
	}()
	return done
}

func (h *authHarness) waitForBlockedStatements(t *testing.T, expected int64) {
	t.Helper()
	deadline := time.NewTimer(pauseDeadline)
	defer deadline.Stop()
	poll := time.NewTicker(5 * time.Millisecond)
	defer poll.Stop()
	for {
		var blocked int64
		if err := h.database.Pool.QueryRow(t.Context(),
			"SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'").Scan(&blocked); err != nil {
			t.Fatal(err)
		}
		if blocked >= expected {
			return
		}
		select {
		case <-deadline.C:
			t.Fatalf("%d statements wait on locks instead of %d", blocked, expected)
		case <-poll.C:
		}
	}
}

func TestReclaimFlagsSubmissions(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	parties := h.issueParties(t)
	card, _ := h.squat(t, parties.tutorToken, memberEmail(30), memberEmail(30))
	issue := h.issued(t, parties.tutorToken, issueJSON(parties.template.ID, toCard(card.ID)))
	frames := h.recordFrames(t)

	h.reclaimed(t, memberEmail(30))

	sent := frames.settle(t, h)
	if tutorFrame := onlyFrame(t, homeworkFramesTo(sent, parties.tutor), "the reclaimed work"); tutorFrame.issue != issue.ID || tutorFrame.lessons != "" {
		t.Fatalf("the reclaim frame is %+v", tutorFrame)
	}
	submission := h.submissionsOf(t, issue.ID)[0].id
	if !hasFrame(sent, parties.tutor, domain.EntitySubmission, submission) {
		t.Fatalf("the tutor got frames %v", framesTo(sent, parties.tutor))
	}
	listed := h.issuesPage(t, parties.tutorToken, map[string][]string{"student": {card.ID}})
	detail := h.issueDetail(t, parties.tutorToken, issue.ID)
	if len(listed.Items) != 1 || listed.Items[0].Submission == nil || !listed.Items[0].Submission.IssuedBeforeReclaim ||
		len(detail.Submissions) != 1 || !detail.Submissions[0].IssuedBeforeReclaim {
		t.Fatalf("the work kept no cue: %+v %+v", listed.Items, detail.Submissions)
	}
}

func TestTutorPurgeIssues(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	parties := h.issueParties(t)
	card := h.linkedCard(t, parties.tutor, 10, domain.RelationshipActive)
	upload := h.libraryUpload(t, parties.tutorToken, domain.ContextPromptImage, "prompt.png", pngBytes(t, 2, 2))
	h.mustAnswer(t, upload, http.StatusCreated)
	pictured := h.createTemplate(t, parties.tutorToken, "Pictured", nil, imageQuestion(blockID(43, 1), uploadedID(t, upload)))
	h.issued(t, parties.tutorToken, issueJSON(pictured.ID, toCard(card)))
	h.issued(t, parties.tutorToken, issueJSON(parties.template.ID, toCard(card)))
	_, work := h.issueWork(t, parties.tutorToken, toCard(card), "Answered", string(domain.AnswerPolicyNever), nil, workBlocks()...)
	answerFile := h.answerFile(t, h.studentToken(t, 10), work[0].id, workQuestion(6), "answer.pdf", 64)
	h.saved(t, h.studentToken(t, 10), work[0].id, answersJSON(t, 1, saveID(1), attached(workQuestion(6), answerFile), typedAnswer(workQuestion(5), "Done")))
	h.mustAnswer(t, h.deleteMe(t, parties.tutorToken, accountPassword), http.StatusNoContent)

	h.at(t, h.now(t).Add(domain.DeletedAccountRetention))
	h.tick(t)

	tutor := parties.tutor.String()
	for name, query := range map[string]string{
		"issues":            "SELECT count(id) FROM issues WHERE tutor_id = $1::uuid",
		"submissions":       "SELECT count(id) FROM submissions WHERE tutor_id = $1::uuid",
		"references":        "SELECT count(attachment_id) FROM attachment_references WHERE ref_kind IN ('issue_snapshot', 'answer') AND $1::text <> ''",
		"answers":           "SELECT count(*) FROM answers WHERE $1::text <> ''",
		"answer charges":    "SELECT count(*) FROM quota_charges WHERE tutor_id = $1::uuid",
		"answer attachment": "SELECT count(id) FROM attachments WHERE context = 'answer' AND state <> 'deleted' AND $1::text <> ''",
	} {
		if count := h.countRows(t, query, tutor); count != 0 {
			t.Errorf("the purged tutor keeps %d %s", count, name)
		}
	}
	if h.userExists(t, tutorEmail) || !h.userExists(t, memberEmail(10)) {
		t.Fatal("the purge did not remove exactly the tutor")
	}
}

func TestStudentPurgeKeepsTutorIssues(t *testing.T) {
	t.Parallel()
	h := newUploadHarness(t)
	parties := h.issueParties(t)
	card := h.linkedCard(t, parties.tutor, 10, domain.RelationshipActive)
	issue := h.issued(t, parties.tutorToken, issueJSON(parties.template.ID, toCard(card)))
	_, work := h.issueWork(t, parties.tutorToken, toCard(card), "Answered", string(domain.AnswerPolicyNever), nil, workBlocks()...)
	answerFile := h.answerFile(t, h.studentToken(t, 10), work[0].id, workQuestion(6), "answer.pdf", 64)
	h.saved(t, h.studentToken(t, 10), work[0].id, answersJSON(t, 1, saveID(1), attached(workQuestion(6), answerFile)))
	picture := h.libraryUpload(t, parties.tutorToken, domain.ContextPromptImage, "retained.png", pngBytes(t, 2, 2))
	h.mustAnswer(t, picture, http.StatusCreated)
	attachment := uploadedID(t, picture)
	template := h.createTemplate(t, parties.tutorToken, "Retained snapshot", nil, imageQuestion(blockID(43, 1), attachment))
	retained := h.issued(t, parties.tutorToken, issueJSON(template.ID, toCard(card)))
	snapshotBytes := h.countRows(t, "SELECT snapshot_bytes_total FROM tutor_profiles WHERE user_id = $1::uuid", parties.tutor.String())
	usage := h.fileUsage(t, parties.tutor)
	h.mustAnswer(t, h.deleteMe(t, h.studentToken(t, 10), accountPassword), http.StatusNoContent)

	h.at(t, h.now(t).Add(domain.DeletedAccountRetention))
	h.tick(t)

	if count := h.countRows(t, "SELECT count(id) FROM submissions WHERE student_id = $1::uuid", (domain.UserID{10}).String()); count != 0 {
		t.Fatalf("the purged student keeps %d submissions", count)
	}
	if h.countRows(t, "SELECT snapshot_bytes_total FROM tutor_profiles WHERE user_id = $1::uuid", parties.tutor.String()) != snapshotBytes || h.countRows(t, "SELECT count(*) FROM attachment_references WHERE ref_kind = 'issue_snapshot' AND ref_id = $1::uuid", retained.ID) != 1 || h.chargesOf(t, attachment) != 1 {
		t.Fatal("student purge removed tutor snapshot references or accounting")
	}
	if h.userExists(t, memberEmail(10)) {
		t.Fatal("the student was not purged")
	}
	if h.countRows(t, "SELECT count(*) FROM answers WHERE submission_id = $1::uuid", work[0].id) != 0 || h.referencesOf(t, answerFile) != 0 ||
		usage-h.fileUsage(t, parties.tutor) != 64+pdfHeaderBytes || !h.storageDeleteQueued(t, answerFile) {
		t.Fatal("the student's purge kept the answers or their file")
	}
	if h.countRows(t, "SELECT count(id) FROM issues WHERE id = $1::uuid AND erase_pending_since IS NULL", issue.ID) != 1 {
		t.Fatal("the student's purge did not keep the tutor's issue")
	}
}
