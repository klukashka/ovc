package domain

import (
	"context"
	"time"
)

const (
	KindPushFanOut OutboxKind = "push.fan_out"
	KindPushSend   OutboxKind = "push.send"

	PushEventTTL = time.Hour
	PushDailyCap = 20

	PushDailyRateLimit RateLimitPurpose = "push_events_day"
)

type PushSeriesLessons []string

type PushEvent struct {
	Kind      OutboxKind `json:"kind"`
	Recipient string     `json:"recipient"`
	Lesson    string     `json:"lesson,omitempty"`
	Operation string     `json:"operation,omitempty"`
	Revision  int32      `json:"revision,omitempty"`
}

type PushSend struct {
	PushEvent
	Subscription string `json:"subscription"`
}

type PushDeliveryError struct {
	Code      string
	Delay     time.Duration
	Permanent bool
}

func (e PushDeliveryError) Error() string {
	return e.Code
}

func (e PushDeliveryError) Unwrap() error {
	if e.Permanent {
		return ErrPermanentEffect
	}
	return nil
}

type PushDeliveryCode string

const (
	PushDelivered         PushDeliveryCode = "sent"
	PushSubscriptionGone  PushDeliveryCode = "gone"
	PushVAPIDRejected     PushDeliveryCode = "vapid_rejected"
	PushProviderRetry     PushDeliveryCode = "provider_retry"
	PushProviderPermanent PushDeliveryCode = "permanent"
	PushTransportFailed   PushDeliveryCode = "transport"
	PushResponseTooLarge  PushDeliveryCode = "response_too_large"
	PushProviderRedirect  PushDeliveryCode = "redirect"
)

type PushDeliveryResult struct {
	Code        PushDeliveryCode
	StatusClass int
	RetryAfter  time.Duration
}

type PushAttempt func(context.Context, time.Time) PushDeliveryResult
