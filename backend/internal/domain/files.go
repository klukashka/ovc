package domain

import (
	"errors"
	"time"
)

type AttachmentID [16]byte

type WhiteboardID [16]byte

func (id WhiteboardID) String() string {
	return formatUUID(id)
}

type EntityID [16]byte

type ScopeKind string

const (
	ScopeRelationship ScopeKind = "relationship"
	ScopeChannel      ScopeKind = "channel"
	ScopeSubmission   ScopeKind = "submission"
)

type AttachmentContext string

const (
	ContextWhiteboard  AttachmentContext = "whiteboard"
	ContextReceipt     AttachmentContext = "receipt"
	ContextAvatar      AttachmentContext = "avatar"
	ContextPromptImage AttachmentContext = "prompt_image"
	ContextLibrary     AttachmentContext = "library"
	ContextChat        AttachmentContext = "chat"
	ContextAnswer      AttachmentContext = "answer"
	ContextCorrected   AttachmentContext = "corrected"
	ContextBankImport  AttachmentContext = "bank_import"
)

type AttachmentState string

const (
	AttachmentUploading AttachmentState = "uploading"
	AttachmentPending   AttachmentState = "pending"
	AttachmentBound     AttachmentState = "bound"
	AttachmentDeleted   AttachmentState = "deleted"
)

type ReferenceKind string

const (
	ReferenceWhiteboard    ReferenceKind = "whiteboard"
	ReferencePaymentMark   ReferenceKind = "payment_mark"
	ReferenceLedgerEntry   ReferenceKind = "ledger_entry"
	ReferenceFinanceRecord ReferenceKind = "finance_record"
	ReferenceMessage       ReferenceKind = "message"
	ReferenceAnswer        ReferenceKind = "answer"
	ReferenceReviewItem    ReferenceKind = "review_item"
	ReferenceMaterial      ReferenceKind = "material"
	ReferenceTemplate      ReferenceKind = "template"
	ReferenceIssueSnapshot ReferenceKind = "issue_snapshot"
	ReferenceLesson        ReferenceKind = "lesson"
	ReferenceSeries        ReferenceKind = "series"
	ReferenceAvatar        ReferenceKind = "avatar"
	ReferenceBankTask      ReferenceKind = "bank_task"
	ReferenceSharedTask    ReferenceKind = "shared_task"
)

var ErrInvalidAvatar = errors.New("the attachment cannot become this account's avatar")

type AttachmentPayload struct {
	Attachment string                   `json:"attachment"`
	Key        string                   `json:"key"`
	Upload     string                   `json:"upload,omitempty"`
	Generation *UploadCleanupGeneration `json:"generation,omitempty"`
	Attempt    *UploadAttemptID         `json:"attempt,omitempty"`
}

const (
	AvatarMaxBytes       = 5_000_000
	AvatarMaxStoredBytes = 10_000_000
	AvatarMaxSide        = 4096
	AvatarKeyPrefix      = "avatars/"
)

const (
	ChatMaxBytes            = 25_000_000
	ChatWebPMaxBytes        = 8 << 20
	ChatDailyBytesPerTutor  = 200_000_000
	ChatOpenUploadsPerUser  = 20
	ChatUploadsPerHour      = 60
	ChatKeyPrefix           = "chat/"
	UploadPartBytes         = 8 << 20
	UploadOverheadBytes     = 64 << 10
	UploadPartHeaderBytes   = 8 << 10
	PreviewMaxPixels        = 50_000_000
	PendingUploadLifetime   = 24 * time.Hour
	UploadDeadlineCeiling   = 10 * time.Minute
	UploadAgeAfterDeadline  = 10 * time.Minute
	DownloadAddressWindow   = 5 * time.Minute
	DownloadAddressMaxAhead = 10*time.Minute + 30*time.Second
)

const (
	ReceiptOpenUploadsPerUser                      = 20
	ReceiptUploadsPerHour                          = 60
	ReceiptMaxBytes                                = 5_000_000
	ReceiptAllowanceBytes                          = 25_000_000
	ReceiptKeyPrefix                               = "receipts/"
	UploadCapacityReceipt      UploadCapacityClass = "receipt"
	LibraryMaxBytes                                = 100_000_000
	PromptImageMaxBytes                            = 5_000_000
	LibraryOpenUploadsPerTutor                     = 20
	LibraryUploadsPerHour                          = 60
	LibraryKeyPrefix                               = "library/"
	WhiteboardKeyPrefix                            = "whiteboards/"
	PromptImageKeyPrefix                           = "prompts/"
)

const (
	HomeworkMaxBytes           = 25_000_000
	HomeworkOpenUploadsPerUser = 20
	HomeworkUploadsPerHour     = 60
	AnswerPendingBytesPerTutor = 100_000_000
	AnswerDailyBytesPerTutor   = 200_000_000
	AnswerKeyPrefix            = "answers/"
	CorrectedKeyPrefix         = "corrected/"
)

type Disposition string

const (
	DispositionAttachment Disposition = "attachment"
	DispositionInline     Disposition = "inline"
)

type UploadRejection string

const (
	RejectedBusy           UploadRejection = "busy"
	RejectedTooLarge       UploadRejection = "too_large"
	RejectedUnsupported    UploadRejection = "unsupported"
	RejectedSessionRevoked UploadRejection = "session_revoked"
	RejectedScope          UploadRejection = "scope"
	RejectedReadOnly       UploadRejection = "read_only"
	RejectedQuota          UploadRejection = "quota"
	RejectedDailyCap       UploadRejection = "daily_cap"
	RejectedPendingCap     UploadRejection = "pending_cap"
	RejectedHourlyCap      UploadRejection = "hourly_cap"
	RejectedContainer      UploadRejection = "container"
	RejectedFilename       UploadRejection = "filename"
	RejectedParts          UploadRejection = "parts"
	RejectedStalled        UploadRejection = "stalled"
	RejectedNotEditable    UploadRejection = "not_editable"
	RejectedPendingBytes   UploadRejection = "pending_bytes"
)

type ChatLimit string

const (
	LimitAttachmentBytes ChatLimit = "attachment_bytes"
	LimitPendingUploads  ChatLimit = "pending_uploads"
	LimitHourlyUploads   ChatLimit = "hourly_uploads"
)

type DownloadRefusal string

const (
	RefusedToken        DownloadRefusal = "token"
	RefusedExpired      DownloadRefusal = "expired"
	RefusedUnreferenced DownloadRefusal = "unreferenced"
)

const FieldWebPTooLarge FieldCode = "webp_too_large"
