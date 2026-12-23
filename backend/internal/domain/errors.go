package domain

import "net/http"

type ErrorCode string

const (
	ErrorInvalidRange               ErrorCode = "invalid_range"
	ErrorBadRequest                 ErrorCode = "bad_request"
	ErrorUnauthenticated            ErrorCode = "unauthenticated"
	ErrorTokenExpired               ErrorCode = "token_expired"
	ErrorInvalidSignature           ErrorCode = "invalid_signature"
	ErrorSignInRefused              ErrorCode = "invalid_credentials"
	ErrorEmailNotVerified           ErrorCode = "email_not_verified"
	ErrorAccountBlocked             ErrorCode = "account_blocked"
	ErrorForbidden                  ErrorCode = "forbidden"
	ErrorNotFound                   ErrorCode = "not_found"
	ErrorMethodNotAllowed           ErrorCode = "method_not_allowed"
	ErrorConflict                   ErrorCode = "conflict"
	ErrorLessonOverlap              ErrorCode = "lesson_overlap"
	ErrorMeetingFull                ErrorCode = "meeting_full"
	ErrorLessonNotLive              ErrorCode = "lesson_not_live"
	ErrorTutorRoomBusy              ErrorCode = "tutor_room_busy"
	ErrorOutsideJoinWindow          ErrorCode = "outside_join_window"
	ErrorIdempotencyKeyReused       ErrorCode = "idempotency_key_reused"
	ErrorLedgerChanged              ErrorCode = "ledger_changed"
	ErrorSharedLedgerMissing        ErrorCode = "shared_ledger_missing"
	ErrorAccountMissing             ErrorCode = "account_missing"
	ErrorSourceNotPrivate           ErrorCode = "source_not_private"
	ErrorTooManyPending             ErrorCode = "too_many_pending"
	ErrorBalanceChanged             ErrorCode = "balance_changed"
	ErrorNotEditable                ErrorCode = "not_editable"
	ErrorAnswerFrozen               ErrorCode = "answer_frozen"
	ErrorAlreadyLinked              ErrorCode = "already_linked"
	ErrorStudentExists              ErrorCode = "student_exists"
	ErrorRelationshipNotActive      ErrorCode = "relationship_not_active"
	ErrorAudienceNotActive          ErrorCode = "audience_not_active"
	ErrorRoleMismatch               ErrorCode = "role_mismatch"
	ErrorInvitationInvalid          ErrorCode = "invitation_invalid"
	ErrorInvitationEmailMismatch    ErrorCode = "invitation_email_mismatch"
	ErrorRelationshipNotProvisional ErrorCode = "relationship_not_provisional"
	ErrorEmailErased                ErrorCode = "email_erased"
	ErrorReturnNotAllowed           ErrorCode = "return_not_allowed"
	ErrorIssueHasSubmissions        ErrorCode = "issue_has_submissions"
	ErrorChannelReadOnly            ErrorCode = "channel_read_only"
	ErrorEditWindowPassed           ErrorCode = "edit_window_passed"
	ErrorExportInProgress           ErrorCode = "export_in_progress"
	ErrorGone                       ErrorCode = "gone"
	ErrorPayloadTooLarge            ErrorCode = "payload_too_large"
	ErrorUnsupportedMediaType       ErrorCode = "unsupported_media_type"
	ErrorValidationFailed           ErrorCode = "validation_failed"
	ErrorLessonInPast               ErrorCode = "lesson_in_past"
	ErrorTutorCodeInvalid           ErrorCode = "tutor_code_invalid"
	ErrorTokenInvalid               ErrorCode = "token_invalid"
	ErrorRateLimited                ErrorCode = "rate_limited"
	ErrorTutorUnavailable           ErrorCode = "tutor_unavailable"
	ErrorInternal                   ErrorCode = "internal"
	ErrorVideoHostNotReady          ErrorCode = "video_host_not_ready"
	ErrorProviderUnavailable        ErrorCode = "provider_unavailable"
	ErrorServiceUnavailable         ErrorCode = "service_unavailable"
	ErrorQuotaExceeded              ErrorCode = "quota_exceeded"
)

type errorDefinition struct {
	code    ErrorCode
	status  int
	message string
}

var errorCatalogue = []errorDefinition{
	{ErrorInvalidRange, http.StatusRequestedRangeNotSatisfiable, "The requested byte range is invalid."},
	{ErrorBadRequest, http.StatusBadRequest, "The request is malformed."},
	{ErrorUnauthenticated, http.StatusUnauthorized, "Authentication is required."},
	{ErrorTokenExpired, http.StatusUnauthorized, "The access token has expired."},
	{ErrorInvalidSignature, http.StatusUnauthorized, "The request signature is invalid."},
	{ErrorSignInRefused, http.StatusUnauthorized, "The email or password is incorrect."},
	{ErrorEmailNotVerified, http.StatusForbidden, "The email address is not confirmed yet."},
	{ErrorAccountBlocked, http.StatusForbidden, "The account is blocked."},
	{ErrorForbidden, http.StatusForbidden, "This action is not allowed."},
	{ErrorNotFound, http.StatusNotFound, "The requested resource does not exist."},
	{ErrorMethodNotAllowed, http.StatusMethodNotAllowed, "This method is not allowed for the resource."},
	{ErrorConflict, http.StatusConflict, "The resource has changed; reload it and try again."},
	{ErrorLessonOverlap, http.StatusConflict, "The lesson overlaps another lesson."},
	{ErrorMeetingFull, http.StatusConflict, "All student seats in this video room are taken."},
	{ErrorLessonNotLive, http.StatusConflict, "The lesson is not live."},
	{ErrorTutorRoomBusy, http.StatusConflict, "Another lesson room is still active or closing."},
	{ErrorOutsideJoinWindow, http.StatusConflict, "The lesson cannot be joined at this time."},
	{ErrorIdempotencyKeyReused, http.StatusConflict, "This key was already used for a different request."},
	{ErrorLedgerChanged, http.StatusConflict, "The ledger details have changed. Refresh the card and choose again."},
	{ErrorSharedLedgerMissing, http.StatusConflict, "This student has no shared ledger."},
	{ErrorAccountMissing, http.StatusConflict, "No student account is linked to this card."},
	{ErrorSourceNotPrivate, http.StatusConflict, "Choose a tutor-only ledger as the source."},
	{ErrorTooManyPending, http.StatusConflict, "There are already five pending payment marks."},
	{ErrorBalanceChanged, http.StatusConflict, "The balance has changed. Refresh the card and check the amount."},
	{ErrorNotEditable, http.StatusConflict, "The resource can no longer be edited."},
	{ErrorAnswerFrozen, http.StatusConflict, "The answer can no longer be changed."},
	{ErrorAlreadyLinked, http.StatusConflict, "The student is already linked."},
	{ErrorStudentExists, http.StatusConflict, "A student with this email already exists."},
	{ErrorRelationshipNotActive, http.StatusConflict, "The relationship is not active."},
	{ErrorAudienceNotActive, http.StatusConflict, "The audience is not active."},
	{ErrorRoleMismatch, http.StatusConflict, "This action is not available for the account's role."},
	{ErrorInvitationInvalid, http.StatusConflict, "The invitation is no longer valid."},
	{ErrorInvitationEmailMismatch, http.StatusConflict, "The invitation is for a different email address."},
	{ErrorRelationshipNotProvisional, http.StatusConflict, "The card is not linked provisionally."},
	{ErrorEmailErased, http.StatusConflict, "The card's email was erased; enter an email first."},
	{ErrorReturnNotAllowed, http.StatusConflict, "The work cannot be returned for revision."},
	{ErrorIssueHasSubmissions, http.StatusConflict, "The assignment already has submissions."},
	{ErrorChannelReadOnly, http.StatusConflict, "The conversation is read-only."},
	{ErrorEditWindowPassed, http.StatusConflict, "The message can no longer be edited."},
	{ErrorExportInProgress, http.StatusConflict, "An export is already being prepared."},
	{ErrorGone, http.StatusGone, "The resource no longer exists."},
	{ErrorPayloadTooLarge, http.StatusRequestEntityTooLarge, "The request body is too large."},
	{ErrorUnsupportedMediaType, http.StatusUnsupportedMediaType, "The request content type is not supported."},
	{ErrorValidationFailed, http.StatusUnprocessableEntity, "The request failed validation."},
	{ErrorLessonInPast, http.StatusUnprocessableEntity, "The lesson time is in the past."},
	{ErrorTutorCodeInvalid, http.StatusUnprocessableEntity, "The tutor code is not valid."},
	{ErrorTokenInvalid, http.StatusUnprocessableEntity, "The link is invalid or has expired."},
	{ErrorRateLimited, http.StatusTooManyRequests, "Too many requests; try again later."},
	{ErrorTutorUnavailable, http.StatusTooManyRequests, "The tutor cannot accept requests right now."},
	{ErrorInternal, http.StatusInternalServerError, "An internal error occurred."},
	{ErrorVideoHostNotReady, http.StatusServiceUnavailable, "The video server is not ready yet."},
	{ErrorProviderUnavailable, http.StatusServiceUnavailable, "The conferencing service is unavailable."},
	{ErrorServiceUnavailable, http.StatusServiceUnavailable, "The service is temporarily unavailable."},
	{ErrorQuotaExceeded, http.StatusInsufficientStorage, "The storage quota is exceeded."},
}

func AllErrorCodes() []ErrorCode {
	codes := make([]ErrorCode, 0, len(errorCatalogue))
	for _, definition := range errorCatalogue {
		codes = append(codes, definition.code)
	}
	return codes
}

func (c ErrorCode) definition() errorDefinition {
	for _, definition := range errorCatalogue {
		if definition.code == c {
			return definition
		}
	}
	if c == ErrorInternal {
		panic("the error catalogue has no internal entry")
	}
	return ErrorInternal.definition()
}

func (c ErrorCode) Listed() ErrorCode {
	return c.definition().code
}

func (c ErrorCode) Message() string {
	return c.definition().message
}

func (c ErrorCode) Status() int {
	return c.definition().status
}

func ErrorCodeForStatus(status int) ErrorCode {
	switch status {
	case http.StatusBadRequest:
		return ErrorBadRequest
	case http.StatusNotFound:
		return ErrorNotFound
	case http.StatusRequestedRangeNotSatisfiable:
		return ErrorInvalidRange
	case http.StatusMethodNotAllowed:
		return ErrorMethodNotAllowed
	case http.StatusUnprocessableEntity:
		return ErrorValidationFailed
	case http.StatusRequestEntityTooLarge:
		return ErrorPayloadTooLarge
	case http.StatusUnsupportedMediaType:
		return ErrorUnsupportedMediaType
	case http.StatusServiceUnavailable:
		return ErrorServiceUnavailable
	}
	if status >= 400 && status < 500 {
		return ErrorBadRequest
	}
	return ErrorInternal
}
