package api_test

import (
	"errors"
	"net/http"
	"net/netip"
	"slices"
	"strings"
	"testing"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/accounts"
	"ovc/backend/internal/services/chat"
)

const clearChatSuspension = "UPDATE channel_members SET suspended_since = NULL WHERE channel_id = $1::uuid AND user_id = $2::uuid"

func (h *authHarness) beginHistoricalChat(t *testing.T, card string) func() {
	t.Helper()
	link := h.storedRelationship(t, card)
	if link.StudentID == nil || link.State != string(domain.RelationshipProvisional) {
		t.Fatalf("expected a provisional link, got %s", link.State)
	}
	student := parsedSessionResource[domain.UserID](t, *link.StudentID)
	restore := h.beginHistoricalHomework(t, student, card)
	channel := h.directChannel(t, card).ID
	h.exec2(t, clearChatSuspension, channel, student.String())
	return func() {
		h.exec2(t, "UPDATE channel_members SET suspended_since = created_at WHERE channel_id = $1::uuid AND user_id = $2::uuid", channel, student.String())
		restore()
	}
}

func (h *authHarness) syncGateChannel(t *testing.T, card string, path domain.MembershipPath) {
	t.Helper()
	ctx := t.Context()
	now := h.now(t)
	id := parsedSessionResource[domain.RelationshipID](t, card)
	mirror := chat.Mirror{Random: h.random, Logger: h.logger}
	if err := h.store.WithTx(ctx, func(repos repositories.Repositories) error {
		return mirror.Apply(ctx, repos, path, chat.Audiences{Relationships: []domain.RelationshipID{id}}, now)
	}); err != nil {
		t.Fatal(err)
	}
}

type provisionalChat struct {
	tutor, student                   domain.UserID
	tutorToken, token, card, channel string
}

func (h *authHarness) provisionalChat(t *testing.T) provisionalChat {
	t.Helper()
	tutor, tutorToken, card, student := provisionalLink(t, h)
	token := accessToken(t, h.login(t, newcomerEmail, newcomerPassword))
	return provisionalChat{tutor: tutor, student: student, tutorToken: tutorToken, token: token, card: card.ID, channel: h.directChannel(t, card.ID).ID}
}

func (p provisionalChat) author(t *testing.T, h *authHarness) chat.Author {
	t.Helper()
	principal, err := h.accounts.Authenticate(t.Context(), p.token)
	if err != nil {
		t.Fatal(err)
	}
	return chat.Author{UserID: principal.UserID, SessionID: principal.SessionID, Role: principal.Role}
}

func TestAProvisionalDirectChatMemberIsSuspended(t *testing.T) {
	t.Parallel()
	for _, surface := range []string{"messages", "search", "read marker", "reactions"} {
		t.Run(surface, func(t *testing.T) {
			t.Parallel()
			h := newFlowHarness(t)
			p := h.provisionalChat(t)
			message := h.sent(t, p.tutorToken, p.channel, "Welcome")
			channel := parsedSessionResource[domain.ChannelID](t, p.channel)
			author := p.author(t, h)
			ctx := t.Context()
			var err error

			switch surface {
			case "messages":
				_, err = h.chat.History(ctx, p.student, channel, chat.HistoryQuery{Limit: 10})
			case "search":
				_, err = h.chat.Search(ctx, p.student, channel, chat.SearchRequest{Term: "Welcome"})
			case "read marker":
				_, err = h.chat.MarkRead(ctx, author, channel, message.Seq)
			case "reactions":
				err = h.chat.React(ctx, author, parsedSessionResource[domain.MessageID](t, message.ID), domain.ReactionHeart)
			}

			if !errors.Is(err, chat.ErrNotFound) {
				t.Fatalf("expected no membership, got %v", err)
			}
			members := h.channelMembers(t, p.channel)
			if len(members) != 2 || !members[p.student.String()].Suspended || members[p.student.String()].LastRead != 0 || members[p.tutor.String()].User == "" || members[p.tutor.String()].Suspended {
				t.Fatalf("unexpected provisional members %+v", members)
			}
		})
	}
	t.Run("unread counts", func(t *testing.T) {
		t.Parallel()
		h := newFlowHarness(t)
		p := h.provisionalChat(t)
		h.sent(t, p.tutorToken, p.channel, "Welcome")

		unread := h.send(t, http.MethodGet, channelsRoute+"/unread", "", jsonCall(p.token))

		h.mustAnswer(t, unread, http.StatusOK)
		if unreadCount(t, unread) != 0 {
			t.Fatalf("unexpected unread channels %s", unread.body)
		}
	})
	t.Run("read ticks", func(t *testing.T) {
		t.Parallel()
		h := newFlowHarness(t)
		p := h.provisionalChat(t)
		h.seedMessages(t, p.channel, p.student, 5)
		log := h.recordFrames(t)

		first, _ := h.readChannel(t, p.tutorToken, p.channel, 2)
		immediate := log.settle(t, h)
		second, _ := h.readChannel(t, p.tutorToken, p.channel, 3)
		h.reclaimed(t, newcomerEmail)
		h.reads.advance(time.Second)
		later := log.settle(t, h)

		h.mustAnswer(t, first, http.StatusOK)
		h.mustAnswer(t, second, http.StatusOK)
		for _, frames := range [][]sentFrame{immediate, later} {
			if readFramesTo(frames, p.tutor, p.channel) != 1 || readFramesTo(frames, p.student, p.channel) != 0 {
				t.Fatalf("unexpected read frames %v", frames)
			}
		}
		if marker := h.sharedMarkerOf(t, p.channel, p.tutor); marker.shared != 0 || marker.lastRead != 3 {
			t.Fatalf("unexpected tutor marker %+v", marker)
		}
	})
	t.Run("pinned frame", func(t *testing.T) {
		t.Parallel()
		h := newFlowHarness(t)
		p := h.provisionalChat(t)
		message := h.sent(t, p.tutorToken, p.channel, "Welcome")
		log := h.recordFrames(t)

		result := h.pin(t, p.tutorToken, p.channel, message.ID)

		h.mustAnswer(t, result, http.StatusNoContent)
		frames := log.settle(t, h)
		if !hasFrame(frames, p.tutor, domain.EntityChannelPin, p.channel) || len(framesTo(frames, p.student)) != 0 {
			t.Fatalf("unexpected pin recipients %v", frames)
		}
	})
	t.Run("downloads", func(t *testing.T) {
		t.Parallel()
		h := newFlowHarness(t)
		p := h.provisionalChat(t)
		file := h.pendingUpload(t, p.tutorToken, p.channel, "welcome.txt", 32)
		h.sent(t, p.tutorToken, p.channel, "Welcome", file)

		result, _ := h.addressOf(t, p.token, file, "")

		assertRefused(t, "provisional attachment", result, http.StatusNotFound, "not_found")
		allowed, _ := h.addressOf(t, p.tutorToken, file, "")
		h.mustAnswer(t, allowed, http.StatusOK)
	})
	t.Run("frame recipients", func(t *testing.T) {
		t.Parallel()
		h := newFlowHarness(t)
		p := h.provisionalChat(t)
		log := h.recordFrames(t)

		message := h.sent(t, p.tutorToken, p.channel, "Welcome")

		frames := log.settle(t, h)
		if !slices.Contains(framesTo(frames, p.tutor), sentFrame{kind: string(domain.FrameMessageNew), id: message.ID}) || len(framesTo(frames, p.student)) != 0 {
			t.Fatalf("unexpected message recipients %v", frames)
		}
	})
	t.Run("presence", func(t *testing.T) {
		t.Parallel()
		h, _ := newScheduledHarness(t, quietTiming())
		p := h.provisionalChat(t)
		log := h.recordFrames(t)

		h.connect(t, p.token)
		h.awaitAnnounced(t, 1, p.student, true)

		if frames := presenceFrames(log.settle(t, h.authHarness)); len(frames) != 0 {
			t.Fatalf("unexpected presence frames %v", frames)
		}
	})
	t.Run("typing", func(t *testing.T) {
		t.Parallel()
		live := newLiveHarness(t, liveTuning{})
		h := live.authHarness
		p := h.provisionalChat(t)
		student := h.connect(t, p.token)
		tutor := h.connect(t, p.tutorToken)
		log := h.recordFrames(t)

		student.typing(t, domain.FrameTypingStart, p.channel, "student")
		denied, _, _ := errorPayload(t, student.expect(t, domain.FrameError))
		tutor.typing(t, domain.FrameTypingStart, p.channel, "tutor")
		skipped := tutor.pongAfter(t, "after-typing")

		if frames := typingFrames(log.settle(t, h)); denied != domain.ErrorNotFound || len(frames) != 0 {
			t.Fatalf("unexpected typing response %s or recipients %v", denied, frames)
		}
		for _, frame := range skipped {
			if frame.Type == domain.FrameError || frame.Type == domain.FrameTyping {
				t.Fatalf("unexpected tutor frame %s", frame.Type)
			}
		}
	})
	t.Run("digest", func(t *testing.T) {
		t.Parallel()
		h := newFlowHarness(t)
		p := h.provisionalChat(t)

		h.sent(t, p.tutorToken, p.channel, "Welcome")

		channels, err := h.store.Repositories().Digests.Channels(t.Context(), p.student)
		if err != nil || len(channels) != 0 || h.digestPending(t, p.student) {
			t.Fatalf("unexpected provisional digest %v, %v", channels, err)
		}
	})
}

func TestConfirmationLiftsTheMemberRowAndCountsTheProvisionalMessagesUnread(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.provisionalChat(t)
	h.sent(t, p.tutorToken, p.channel, "First")
	h.sent(t, p.tutorToken, p.channel, "Second")
	before := h.sharedMarkerOf(t, p.channel, p.student)
	suspended := h.channelMembers(t, p.channel)[p.student.String()].Suspended

	confirmed := h.confirmInOwnBrowser(t, newcomerEmail, p.token)

	h.mustAnswer(t, confirmed, http.StatusOK)
	result, item := h.channelCall(t, p.token, p.channel)
	h.mustAnswer(t, result, http.StatusOK)
	member := h.channelMembers(t, p.channel)[p.student.String()]
	after := h.sharedMarkerOf(t, p.channel, p.student)
	channel := h.directChannel(t, p.card)
	if !suspended || member.Suspended || channel.LastSeq != 2 || member.Digested != channel.LastSeq || after.lastRead != before.lastRead || after.shared != before.shared || item.UnreadCount != 2 || channel.ProvisionalThroughSeq != nil {
		t.Fatalf("channel %+v, member %+v, markers %+v to %+v, unread %d", channel, member, before, after, item.UnreadCount)
	}
	if count := h.countLogs(`"msg":"chat.member.lifted"`, p.channel); count != 1 {
		t.Fatalf("found %d lifts", count)
	}
}

func TestConfirmationPreservesTheStudentsHistoricalReadPosition(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.provisionalChat(t)
	restore := h.beginHistoricalChat(t, p.card)
	h.sent(t, p.tutorToken, p.channel, "Already read")
	read, _ := h.readChannel(t, p.token, p.channel, 1)
	restore()
	h.sent(t, p.tutorToken, p.channel, "Unread")

	confirmed := h.confirmInOwnBrowser(t, newcomerEmail, p.token)

	h.mustAnswer(t, read, http.StatusOK)
	h.mustAnswer(t, confirmed, http.StatusOK)
	marker := h.sharedMarkerOf(t, p.channel, p.student)
	result, item := h.channelCall(t, p.token, p.channel)
	h.mustAnswer(t, result, http.StatusOK)
	if marker.shared != 1 || marker.lastRead != 1 || item.UnreadCount != 1 {
		t.Fatalf("unexpected historical marker %+v, unread %d", marker, item.UnreadCount)
	}
}

func TestTheConfirmedStudentCanSearchTheTutorsProvisionalMessages(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.provisionalChat(t)
	h.sent(t, p.tutorToken, p.channel, "Welcome aboard")
	h.mustAnswer(t, h.confirmInOwnBrowser(t, newcomerEmail, p.token), http.StatusOK)

	found := h.searched(t, p.token, p.channel, "Welcome", nil)

	if !slices.Equal(bodiesOf(found), []string{"Welcome aboard"}) {
		t.Fatalf("unexpected search results %v", bodiesOf(found))
	}
}

func TestAReclaimOfASuspendedMemberSetsProvisionalThroughSeqOnce(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.provisionalChat(t)
	h.sent(t, p.tutorToken, p.channel, "First")
	before := h.channelMembers(t, p.channel)[p.student.String()]
	log := h.recordFrames(t)

	owner := h.reclaimed(t, newcomerEmail)
	frames := log.settle(t, h)
	first := h.directChannel(t, p.card)
	h.sent(t, p.tutorToken, p.channel, "Second")
	h.syncGateChannel(t, p.card, domain.PathReclaim)
	second := h.directChannel(t, p.card)
	pending := h.channelMembers(t, p.channel)[p.student.String()]
	kept := h.decideReclaim(t, owner, reclaimChoice{KeepLinks: []string{p.card}})

	h.mustAnswer(t, kept, http.StatusOK)
	if !hasFrame(frames, p.tutor, domain.EntityChannel, p.channel) || hasFrame(frames, p.student, domain.EntityChannel, p.channel) {
		t.Fatalf("unexpected reclaim recipients %v", frames)
	}
	after := h.channelMembers(t, p.channel)[p.student.String()]
	if !before.Suspended || first.LastSeq != 1 || first.ProvisionalThroughSeq == nil || *first.ProvisionalThroughSeq != first.LastSeq ||
		!pending.Suspended || second.LastSeq != 2 || second.ProvisionalThroughSeq == nil || *second.ProvisionalThroughSeq != first.LastSeq ||
		after.Suspended || after.Digested != second.LastSeq || after.LastRead != before.LastRead {
		t.Fatalf("channels %+v to %+v, members %+v to %+v to %+v", first, second, before, pending, after)
	}
	if h.countLogs(`"msg":"chat.member.suspended"`, p.channel, `"cause":"reclaim"`) != 1 || h.countLogs(`"msg":"chat.member.lifted"`, p.channel) != 1 {
		t.Fatal("expected a single reclaim and lift")
	}
}

func TestSyncResuspendsAnUnsuspendedProvisionalMember(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.provisionalChat(t)
	h.exec2(t, clearChatSuspension, p.channel, p.student.String())
	before := h.countLogs(`"msg":"chat.member.suspended"`, p.channel, `"cause":"provisional"`)
	log := h.recordFrames(t)

	h.syncGateChannel(t, p.card, domain.PathLinking)

	frames := log.settle(t, h)
	after := h.countLogs(`"msg":"chat.member.suspended"`, p.channel, `"cause":"provisional"`)
	member := h.channelMembers(t, p.channel)[p.student.String()]
	if !member.Suspended || after != before+1 || h.directChannel(t, p.card).ProvisionalThroughSeq != nil ||
		!hasFrame(frames, p.tutor, domain.EntityChannel, p.channel) || len(framesTo(frames, p.student)) != 0 {
		t.Fatalf("member %+v, %d new suspensions, frames %v", member, after-before, frames)
	}
}

func TestATutorSeesNoPresenceOfASuspendedProvisionalStudent(t *testing.T) {
	t.Parallel()
	h, _ := newScheduledHarness(t, quietTiming())
	p := h.provisionalChat(t)
	h.connect(t, p.token)
	h.awaitAnnounced(t, 1, p.student, true)

	result, item := h.channelCall(t, p.tutorToken, p.channel)

	h.mustAnswer(t, result, http.StatusOK)
	if !item.Unconfirmed || item.UserID != nil || item.Online != nil {
		t.Fatalf("unexpected provisional presence %s", result.body)
	}
}

func TestATutorSeesThePresenceOfAStudentWhoConfirmed(t *testing.T) {
	t.Parallel()
	h, _ := newScheduledHarness(t, quietTiming())
	p := h.provisionalChat(t)
	h.mustAnswer(t, h.confirmInOwnBrowser(t, newcomerEmail, p.token), http.StatusOK)
	h.connect(t, p.token)
	h.awaitAnnounced(t, 1, p.student, true)

	result, item := h.channelCall(t, p.tutorToken, p.channel)

	h.mustAnswer(t, result, http.StatusOK)
	if item.Unconfirmed || item.UserID == nil || *item.UserID != p.student.String() || item.Online == nil || !*item.Online {
		t.Fatalf("missing confirmed presence %s", result.body)
	}
}

func TestTheLiftRemovesReactionsMadeBeforeTheSuspension(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.provisionalChat(t)
	msg := h.sent(t, p.tutorToken, p.channel, "Welcome")
	h.exec2(t, "INSERT INTO message_reactions (message_id,user_id,reaction,created_at) VALUES ($1::uuid,$2::uuid,'heart',now())", msg.ID, p.student.String())
	tutorReaction := h.react(t, p.tutorToken, msg.ID, "check")

	confirmed := h.confirmInOwnBrowser(t, newcomerEmail, p.token)

	h.mustAnswer(t, confirmed, http.StatusOK)
	h.mustAnswer(t, tutorReaction, http.StatusNoContent)
	reactions := h.reactionsIn(t, p.token, p.channel, msg.ID)
	if len(reactions) != 1 || reactions[0].Reaction != "check" || reactions[0].Count != 1 || reactions[0].Mine ||
		h.countRows(t, "SELECT count(*) FROM message_reactions WHERE user_id = $1::uuid", p.student.String()) != 0 {
		t.Fatalf("unexpected reactions after confirmation %+v", reactions)
	}
}

func TestChatMemberSuspensionAndLiftLogIdentifiersOnly(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	p := h.provisionalChat(t)
	const body = "Private welcome sentinel"
	h.sent(t, p.tutorToken, p.channel, body)

	confirmed := h.confirmInOwnBrowser(t, newcomerEmail, p.token)

	h.mustAnswer(t, confirmed, http.StatusOK)
	for _, event := range []string{"chat.member.suspended", "chat.member.lifted"} {
		records := h.exportRecords(t, event)
		if len(records) != 1 {
			t.Fatalf("found %d records for %s", len(records), event)
		}
		record := records[0]
		expected := map[string]string{"msg": event, "level": "INFO", "user_id": p.student.String(), "channel_id": p.channel, "relationship_id": p.card}
		if event == "chat.member.suspended" {
			expected["cause"] = "provisional"
		}
		for key, value := range expected {
			if decodedAs[string](t, record[key]) != value {
				t.Errorf("unexpected %s on %s", key, event)
			}
		}
		for key, value := range record {
			if _, ok := expected[key]; !ok && key != "time" && key != "request_id" && key != "role" {
				t.Errorf("unexpected field %s on %s", key, event)
			}
			for _, private := range []string{body, newcomerEmail, cardName, studentAccountName} {
				if strings.Contains(string(value), private) {
					t.Errorf("private content in %s on %s", key, event)
				}
			}
		}
	}
}

func TestExternalEmailConfirmationLiftsTheExistingProvisionalChat(t *testing.T) {
	t.Parallel()
	h := newFlowHarness(t)
	ctx := t.Context()
	tutor, tutorToken := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 1, tutorEmail)
	requested, _ := h.signedInAs(t, domain.RoleTutor, domain.AccountActive, 2, "requested@example.org")
	proof, err := h.accounts.CompleteExternalLogin(ctx, "vk", "registration-test-subject")
	if err != nil {
		t.Fatal(err)
	}
	tutorCode := h.storedCode(t, requested).Display()
	form := accounts.Registration{TermsVersion: domain.CurrentTermsVersion, ConsentVersion: string(domain.CurrentConsentVersion), Role: domain.RoleStudent, Name: "Test student", Email: newcomerEmail, Language: domain.LanguageEnglish, Timezone: "Europe/Moscow", Consent: true, TutorCode: &tutorCode}
	if err := h.accounts.RegisterExternal(ctx, form, proof.Ticket, netip.MustParseAddr(homeAddress)); err != nil {
		t.Fatal(err)
	}
	student := h.userID(t, newcomerEmail)
	card := h.seedCard(t, tutor, 12, domain.RelationshipProvisional, &student)
	h.syncGateChannel(t, card, domain.PathLinking)
	channel := h.directChannel(t, card).ID
	h.sent(t, tutorToken, channel, "Welcome")
	before := h.channelMembers(t, channel)[student.String()]
	h.tick(t)
	token := latestToken(t, h.mailTo(t, newcomerEmail), confirmSubject)

	_, confirmed, err := h.accounts.ConfirmExternalEmail(ctx, token, proof.Ticket)

	if err != nil || !confirmed {
		t.Fatalf("external confirmation failed %v", err)
	}
	after := h.channelMembers(t, channel)[student.String()]
	if !before.Suspended || after.Suspended || after.Digested != 1 || after.LastRead != before.LastRead || h.countLogs(`"msg":"chat.member.lifted"`, channel) != 1 {
		t.Fatalf("unexpected membership change %+v to %+v", before, after)
	}
}
