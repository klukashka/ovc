package domain

import (
	"encoding/hex"
	"fmt"
	"time"
)

type NotificationEvent string

const (
	NotificationLowBalance          NotificationEvent = "low_balance"
	NotificationPaymentMarked       NotificationEvent = "payment_marked"
	EventLowBalance                 OutboxKind        = "finance.low_balance"
	EventPaymentMarked              OutboxKind        = "finance.payment_marked"
	PurposeLowBalanceEmails         RateLimitPurpose  = "low_balance_emails"
	PurposePaymentMarkEmails        RateLimitPurpose  = "payment_mark_emails"
	NotificationInvitationAccepted  NotificationEvent = "invitation.accepted"
	NotificationJoinRequestAccepted NotificationEvent = "join_request.accepted"
	NotificationJoinRequestDeclined NotificationEvent = "join_request.declined"
	NotificationRelationshipEnded   NotificationEvent = "relationship.ended"
	NotificationGroupArchived       NotificationEvent = "group.archived"
	NotificationIssueWithdrawn      NotificationEvent = "issue.withdrawn"
)

func NotificationEvents() []NotificationEvent {
	return []NotificationEvent{
		NotificationLowBalance, NotificationPaymentMarked, NotificationInvitationAccepted, NotificationJoinRequestAccepted, NotificationJoinRequestDeclined, NotificationRelationshipEnded,
		NotificationGroupArchived, NotificationIssueWithdrawn, NotificationExportReady, NotificationExportFailed,
	}
}

type LowBalanceNotice struct {
	Recipient      string `json:"recipient"`
	RelationshipID string `json:"relationship_id"`
}
type PaymentMarkedNotice struct {
	MarkID string `json:"mark_id"`
}
type NotificationLinkKind string

const (
	LinkStudentCard NotificationLinkKind = "student_card"
	LinkMyTutors    NotificationLinkKind = "my_tutors"
	LinkAssignment  NotificationLinkKind = "assignment"
)

const NotificationRetention = 14 * 24 * time.Hour

func InvitationAcceptedKey(invitation InvitationID, tutor UserID) string {
	return fmt.Sprintf("%s:%s:%s", NotificationInvitationAccepted, invitation, tutor)
}

func JoinRequestAcceptedKey(request JoinRequestID, student UserID) string {
	return fmt.Sprintf("%s:%s:%s", NotificationJoinRequestAccepted, request, student)
}

func JoinRequestDeclinedKey(request JoinRequestID, student UserID) string {
	return fmt.Sprintf("%s:%s:%s", NotificationJoinRequestDeclined, request, student)
}

func RelationshipEndedKey(relationship RelationshipID, endedAtMicros int64) string {
	return fmt.Sprintf("%s:%s:%d", EventRelationshipEnded, hex.EncodeToString(relationship[:]), endedAtMicros)
}

const (
	RecentUpdateWindow = 14 * 24 * time.Hour
	RecentUpdateLimit  = 10
)

func RecentUpdateEvents(role Role) []NotificationEvent {
	switch role {
	case RoleTutor:
		return []NotificationEvent{NotificationLowBalance, NotificationPaymentMarked, NotificationInvitationAccepted, NotificationRelationshipEnded, NotificationExportReady, NotificationExportFailed}
	case RoleStudent:
		return []NotificationEvent{
			NotificationJoinRequestAccepted, NotificationJoinRequestDeclined, NotificationRelationshipEnded, NotificationGroupArchived,
			NotificationIssueWithdrawn, NotificationExportReady, NotificationExportFailed,
		}
	}
	return nil
}
