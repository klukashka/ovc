package files

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

const (
	downloadTokenReceipt byte = 3
	receiptPayloadBytes       = referencePayloadBytes + 1
	paymentMarkCode      byte = 9
	ledgerEntryCode      byte = 10
	financeRecordCode    byte = 11
	tutorGrant           byte = 1
	studentGrant         byte = 2
)

func receiptKind(kind domain.ReferenceKind) bool {
	return kind == domain.ReferencePaymentMark || kind == domain.ReferenceLedgerEntry || kind == domain.ReferenceFinanceRecord
}

func (s *Service) receiptForViewer(ctx context.Context, repos repositories.Repositories, viewer domain.UserID, id domain.AttachmentID, reference DownloadReference, request AddressRequest, now time.Time) (DownloadAddress, error) {
	grants, err := repos.Attachments.ReceiptGrants(ctx, id)
	if err != nil {
		return DownloadAddress{}, err
	}
	for _, grant := range grants {
		if grant.ViewerID != viewer {
			continue
		}
		if !receiptKind(reference.Kind) {
			return DownloadAddress{}, ErrInvalidReference
		}
		if grant.RefKind == reference.Kind && grant.RefID == reference.Item {
			disposition, valid := request.disposition(grant.Width)
			if !valid {
				return DownloadAddress{}, ErrInvalidDisposition
			}
			return s.ReceiptAddress(id, reference, grant.Role, viewer, disposition, now)
		}
	}
	return DownloadAddress{}, ErrNotFound
}

func (s *Service) ReceiptAddress(id domain.AttachmentID, reference DownloadReference, role domain.Role, viewer domain.UserID, disposition domain.Disposition, now time.Time) (DownloadAddress, error) {
	expires := downloadExpiry(now)
	claims := downloadClaims{Attachment: id, Reference: reference, ExpiresAt: expires, Disposition: disposition}
	token, err := s.tokens.receiptToken(claims, role, viewer)
	if err != nil {
		return DownloadAddress{}, err
	}
	return DownloadAddress{URL: downloadRoute + id.String() + downloadQuery + token, ExpiresAt: expires}, nil
}

func (t downloadTokens) receiptToken(claims downloadClaims, role domain.Role, viewer domain.UserID) (string, error) {
	if (role != domain.RoleTutor && role != domain.RoleStudent) || viewer == (domain.UserID{}) {
		return "", errUnmintableReference
	}
	var code byte
	switch claims.Reference.Kind {
	case domain.ReferencePaymentMark:
		code = paymentMarkCode
	case domain.ReferenceLedgerEntry:
		code = ledgerEntryCode
	case domain.ReferenceFinanceRecord:
		if role != domain.RoleTutor {
			return "", errUnmintableReference
		}
		code = financeRecordCode
	case domain.ReferenceMessage, domain.ReferenceAnswer, domain.ReferenceReviewItem, domain.ReferenceMaterial,
		domain.ReferenceTemplate, domain.ReferenceIssueSnapshot, domain.ReferenceLesson, domain.ReferenceSeries,
		domain.ReferenceAvatar, domain.ReferenceBankTask, domain.ReferenceSharedTask, domain.ReferenceWhiteboard:
		return "", errUnmintableReference
	default:
		return "", errUnmintableReference
	}
	grant := tutorGrant
	if role == domain.RoleStudent {
		grant = studentGrant
	}
	payload := make([]byte, 0, receiptPayloadBytes+sha256.Size)
	payload = append(payload, downloadTokenReceipt)
	payload = append(payload, claims.Attachment[:]...)
	payload = append(payload, code)
	payload = appendDownloadTail(payload, claims)
	payload = append(payload, grant)
	mac := t.keys.DownloadMAC(append(payload, viewer[:]...))
	return base64.RawURLEncoding.EncodeToString(append(payload, mac...)), nil
}

func receiptTokenLength(token string) bool {
	return len(token) == base64.RawURLEncoding.EncodedLen(receiptPayloadBytes+sha256.Size)
}

func parseReceiptToken(token string, now time.Time) (downloadClaims, error) {
	if !receiptTokenLength(token) {
		return downloadClaims{}, errDownloadTokenMalformed
	}
	raw, err := base64.RawURLEncoding.Strict().DecodeString(token)
	if err != nil || len(raw) != receiptPayloadBytes+sha256.Size || raw[0] != downloadTokenReceipt {
		return downloadClaims{}, errDownloadTokenMalformed
	}
	var claims downloadClaims
	copy(claims.Attachment[:], raw[1:1+downloadIDBytes])
	switch raw[1+downloadIDBytes] {
	case paymentMarkCode:
		claims.Reference.Kind = domain.ReferencePaymentMark
	case ledgerEntryCode:
		claims.Reference.Kind = domain.ReferenceLedgerEntry
	case financeRecordCode:
		if raw[referencePayloadBytes] != tutorGrant {
			return downloadClaims{}, errDownloadTokenMalformed
		}
		claims.Reference.Kind = domain.ReferenceFinanceRecord
	default:
		return downloadClaims{}, errDownloadTokenMalformed
	}
	return parseDownloadTail(claims, raw[2+downloadIDBytes:referencePayloadBytes], now)
}

func (s *Service) verifiedReceipt(ctx context.Context, claims downloadClaims, token string) (repositories.ServableFile, error) {
	grants, err := s.deps.Store.Repositories().Attachments.ReceiptGrants(ctx, claims.Attachment)
	if err != nil {
		return repositories.ServableFile{}, err
	}
	for _, grant := range grants {
		if grant.RefKind != claims.Reference.Kind || grant.RefID != claims.Reference.Item {
			continue
		}
		expected, err := s.tokens.receiptToken(claims, grant.Role, grant.ViewerID)
		if err != nil {
			return repositories.ServableFile{}, err
		}
		if hmac.Equal([]byte(expected), []byte(token)) {
			return repositories.ServableFile{StorageKey: grant.StorageKey, MediaType: grant.MediaType, SizeBytes: grant.SizeBytes, Filename: grant.Filename, Width: grant.Width, Context: grant.Context}, nil
		}
	}
	return repositories.ServableFile{}, repositories.ErrNotFound
}
