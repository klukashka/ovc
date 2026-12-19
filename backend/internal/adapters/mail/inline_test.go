package mail

import (
	"bytes"
	"encoding/base64"
	"errors"
	"image/png"
	"io"
	"mime"
	"mime/multipart"
	"net/mail"
	"strings"
	"testing"
	"time"
)

func readInlinePart(t *testing.T, reader *multipart.Reader, want string) (*multipart.Part, map[string]string) {
	t.Helper()
	p, err := reader.NextPart()
	if err != nil {
		t.Fatal(err)
	}
	contentType, params, err := mime.ParseMediaType(p.Header.Get("Content-Type"))
	if err != nil || contentType != want {
		t.Fatalf("expected %s, got %s (%v)", want, contentType, err)
	}
	return p, params
}

func TestInlineIllustrations(t *testing.T) {
	t.Parallel()
	for _, name := range []string{"account", "security", "lesson", "homework", "digest", "relationship"} {
		t.Run(name, func(t *testing.T) {
			m := Message{To: "reader@example.org", Subject: "OVC", Date: time.Unix(1000, 0), MessageID: "notice@example.org", Text: "Plain",
				HTML:        `<img src="cid:ovc-logo"><img src="cid:ovc-` + name + `"><a href="https://example.org/">OVC</a>`,
				Unsubscribe: "https://example.org/api/v1/unsubscribe?token=sample"}

			raw, err := compose("sender@example.org", m)

			if err != nil {
				t.Fatal(err)
			}
			msg, err := mail.ReadMessage(bytes.NewReader(raw))
			if err != nil {
				t.Fatal(err)
			}
			if msg.Header.Get(headerListUnsubscribe) != "<"+m.Unsubscribe+">" || msg.Header.Get(headerListUnsubscribePost) != oneClickUnsubscribe {
				t.Fatal("missing unsubscribe headers")
			}
			media, params, err := mime.ParseMediaType(msg.Header.Get("Content-Type"))
			if err != nil || media != "multipart/alternative" {
				t.Fatalf("invalid alternatives: %v", err)
			}
			outer := multipart.NewReader(msg.Body, params["boundary"])
			plain, _ := readInlinePart(t, outer, "text/plain")
			if b, err := io.ReadAll(plain); err != nil || string(b) != m.Text {
				t.Fatalf("plain text mismatch: %v", err)
			}
			related, attrs := readInlinePart(t, outer, "multipart/related")
			if attrs["type"] != "text/html" {
				t.Fatal("wrong related root")
			}
			inner := multipart.NewReader(related, attrs["boundary"])
			html, _ := readInlinePart(t, inner, "text/html")
			b, err := io.ReadAll(html)
			if err != nil {
				t.Fatal(err)
			}
			if !bytes.Contains(b, []byte(`href="https://example.org/"`)) {
				t.Fatal("missing action")
			}
			for _, asset := range []string{"logo", name} {
				part, _ := readInlinePart(t, inner, "image/png")
				id := strings.Trim(part.Header.Get("Content-ID"), "<>")
				if !strings.HasPrefix(id, asset+".") || !strings.Contains(string(b), `src="cid:`+id+`"`) || part.Header.Get("Content-Disposition") != "inline" {
					t.Fatal("unmatched inline image")
				}
				if _, err := png.Decode(base64.NewDecoder(base64.StdEncoding, part)); err != nil {
					t.Fatal(err)
				}
			}
			for _, reader := range []*multipart.Reader{inner, outer} {
				if _, err := reader.NextPart(); !errors.Is(err, io.EOF) {
					t.Fatalf("unexpected trailing part: %v", err)
				}
			}
		})
	}
}

func TestInvalidInlineSet(t *testing.T) {
	t.Parallel()
	m := Message{To: "reader@example.org", Subject: "OVC", Date: time.Unix(1000, 0), MessageID: "notice@example.org", Text: "Plain", HTML: `<img src="cid:ovc-logo"><img src="cid:ovc-unknown">`}

	_, err := compose("sender@example.org", m)

	if !errors.Is(err, ErrInvalidMessage) {
		t.Fatalf("unexpected error: %v", err)
	}
}
