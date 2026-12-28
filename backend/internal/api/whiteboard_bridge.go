package api

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"strconv"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/services/boards"
	"ovc/backend/internal/services/files"
	"ovc/backend/internal/services/meetings"
)

type whiteboardBridgeRequest struct {
	Meeting      string          `json:"meeting"`
	CreateTime   int64           `json:"create_time"`
	Participant  string          `json:"participant"`
	Board        string          `json:"board,omitempty"`
	Title        string          `json:"title,omitempty"`
	BrowserProof string          `json:"browser_proof"`
	Snapshot     json.RawMessage `json:"snapshot,omitempty"`
}

type whiteboardMetadata struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	CreatedAt string `json:"created_at"`
	IsCopy    bool   `json:"is_copy,omitempty"`
}

type whiteboardMetadataList struct {
	Items []whiteboardMetadata `json:"items"`
}

func whiteboardMetadataOf(board files.WhiteboardEntry) whiteboardMetadata {
	return whiteboardMetadata{
		ID: board.ID.String(), Title: board.Title,
		CreatedAt: board.CreatedAt.UTC().Format(time.RFC3339Nano), IsCopy: board.IsCopy,
	}
}

func whiteboardListOf(entries []files.WhiteboardEntry) whiteboardMetadataList {
	items := make([]whiteboardMetadata, 0, len(entries))
	for _, entry := range entries {
		items = append(items, whiteboardMetadataOf(entry))
	}
	return whiteboardMetadataList{Items: items}
}

func NewWhiteboardBridge(lifecycle *meetings.Lifecycle, storage *files.Service, logger *slog.Logger) http.Handler {
	mux := http.NewServeMux()
	slots := make(chan struct{}, 4)
	register := func(path string, process func(http.ResponseWriter, context.Context, files.WhiteboardRoomGuard, whiteboardBridgeRequest) error) {
		mux.HandleFunc("POST "+path, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("X-Content-Type-Options", "nosniff")
			if r.TLS == nil || len(r.TLS.VerifiedChains) == 0 || len(r.TLS.PeerCertificates) == 0 ||
				r.TLS.PeerCertificates[0].VerifyHostname("ovc-meet-whiteboards") != nil {
				w.WriteHeader(http.StatusForbidden)
				return
			}
			select {
			case slots <- struct{}{}:
				defer func() { <-slots }()
			default:
				w.WriteHeader(http.StatusTooManyRequests)
				return
			}
			request, err := readWhiteboardBridgeRequest(w, r)
			if err != nil {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			meeting, hasMeeting := domain.ParseUUID[domain.ProviderMeetingID](request.Meeting)
			participant, hasParticipant := domain.ParseUUID[domain.ParticipantID](request.Participant)
			if !hasMeeting || !hasParticipant || request.CreateTime <= 0 || len(request.BrowserProof) != 43 {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			session := meetings.ProviderBoardSession{
				Meeting: meeting, Participant: participant, CreateTime: domain.ProviderCreateTime(request.CreateTime), BrowserProof: core.NewSecret(request.BrowserProof),
			}
			guard := func(ctx context.Context, operation meetings.TutorBoardTransaction) error {
				return lifecycle.WithProviderBoardSession(ctx, session, operation)
			}
			if err := process(w, r.Context(), guard, request); err != nil {
				status := whiteboardBridgeStatus(err)
				if status >= http.StatusInternalServerError {
					logger.LogAttrs(r.Context(), slog.LevelError, "whiteboard.bridge.failed", slog.Int("status", status))
				}
				w.WriteHeader(status)
			}
		})
	}
	register("/internal/whiteboards/list", func(w http.ResponseWriter, ctx context.Context, guard files.WhiteboardRoomGuard, _ whiteboardBridgeRequest) error {
		entries, err := storage.ListRoomWhiteboards(ctx, guard)
		if err != nil {
			return err
		}
		writeWhiteboardJSON(w, logger, ctx, whiteboardListOf(entries))
		return nil
	})
	register("/internal/whiteboards/save", func(w http.ResponseWriter, ctx context.Context, guard files.WhiteboardRoomGuard, request whiteboardBridgeRequest) error {
		entry, err := storage.SaveRoomWhiteboard(ctx, guard, request.Title, request.Snapshot)
		if err != nil {
			return err
		}
		writeWhiteboardJSON(w, logger, ctx, whiteboardMetadataOf(entry))
		return nil
	})
	register("/internal/whiteboards/open", func(w http.ResponseWriter, ctx context.Context, guard files.WhiteboardRoomGuard, request whiteboardBridgeRequest) error {
		id, valid := domain.ParseUUID[domain.WhiteboardID](request.Board)
		if !valid {
			return meetings.ErrNotFound
		}
		snapshot, err := storage.OpenRoomWhiteboard(ctx, guard, id)
		if err != nil {
			return err
		}
		w.Header().Set("X-OVC-Board-Id", snapshot.ID.String())
		w.Header().Set("X-OVC-Board-Retained", strconv.FormatBool(snapshot.Retained))
		writeWhiteboardJSON(w, logger, ctx, json.RawMessage(snapshot.Snapshot))
		return nil
	})
	return mux
}

func readWhiteboardBridgeRequest(w http.ResponseWriter, r *http.Request) (whiteboardBridgeRequest, error) {
	var request whiteboardBridgeRequest
	media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || media != "application/json" {
		return request, boards.ErrInvalidSnapshot
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, boards.MaxSnapshotBytes+(4<<10)))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&request); err != nil {
		return request, err
	}
	if err := decoder.Decode(new(json.RawMessage)); !errors.Is(err, io.EOF) {
		return request, boards.ErrInvalidSnapshot
	}
	return request, nil
}

func whiteboardBridgeStatus(err error) int {
	var throttled *files.ThrottledError
	switch {
	case errors.Is(err, meetings.ErrNotFound), errors.Is(err, meetings.ErrUnauthenticated),
		errors.Is(err, files.ErrNotFound), errors.Is(err, files.ErrOutOfScope):
		return http.StatusNotFound
	case errors.Is(err, files.ErrWhiteboardRevision):
		return http.StatusConflict
	case errors.Is(err, files.ErrQuotaExceeded), errors.Is(err, files.ErrWhiteboardLimit):
		return http.StatusInsufficientStorage
	case errors.Is(err, boards.ErrInvalidSnapshot), errors.Is(err, files.ErrWhiteboardTitle):
		return http.StatusUnprocessableEntity
	case errors.As(err, &throttled):
		return http.StatusTooManyRequests
	case errors.Is(err, context.DeadlineExceeded), errors.Is(err, context.Canceled):
		return http.StatusServiceUnavailable
	default:
		return http.StatusInternalServerError
	}
}

func writeWhiteboardJSON[T interface {
	whiteboardMetadata | whiteboardMetadataList | json.RawMessage
}](w http.ResponseWriter, logger *slog.Logger, ctx context.Context, value T) {
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(value); err != nil {
		logger.LogAttrs(ctx, slog.LevelWarn, "whiteboard.bridge.response_failed")
	}
}
