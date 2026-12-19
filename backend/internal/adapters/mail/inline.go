package mail

import (
	"embed"
	"encoding/base64"
	"fmt"
	"io"
	"mime/multipart"
	"net/textproto"
	"strings"
)

//go:embed art/*.png
var illustrations embed.FS

func writeHTML(parts *multipart.Writer, html string) error {
	if !strings.Contains(html, `src="cid:ovc-logo"`) {
		return writePart(parts, "text/html; charset=utf-8", html)
	}
	boundary := parts.Boundary()
	var names []string
	for _, name := range []string{"logo", "account", "security", "digest", "homework", "lesson", "relationship"} {
		ref := `src="cid:ovc-` + name + `"`
		if strings.Contains(html, ref) {
			names = append(names, name)
			html = strings.ReplaceAll(html, ref, `src="cid:`+imageID(name, boundary)+`"`)
		}
	}
	if len(names) != 2 || strings.Contains(html, `src="cid:ovc-`) {
		return fmt.Errorf("%w: unexpected inline image set", ErrInvalidMessage)
	}
	nestedBoundary := "related-" + boundary
	header := `multipart/related; type="text/html"; boundary="` + nestedBoundary + `"`
	part, err := parts.CreatePart(textproto.MIMEHeader{"Content-Type": {header}})
	if err != nil {
		return fmt.Errorf("create HTML container: %w", err)
	}
	inner := multipart.NewWriter(part)
	if err := inner.SetBoundary(nestedBoundary); err != nil {
		return fmt.Errorf("set HTML boundary: %w", err)
	}
	if err := writePart(inner, "text/html; charset=utf-8", html); err != nil {
		return err
	}
	for _, name := range names {
		if err := writeImage(inner, name, imageID(name, boundary)); err != nil {
			return err
		}
	}
	if err := inner.Close(); err != nil {
		return fmt.Errorf("finish HTML container: %w", err)
	}
	return nil
}

func imageID(name, boundary string) string {
	return name + "." + boundary + "@ovc.invalid"
}

func writeImage(parts *multipart.Writer, name, id string) error {
	data, err := illustrations.ReadFile("art/" + name + ".png")
	if err != nil {
		return fmt.Errorf("read mail illustration: %w", err)
	}
	part, err := parts.CreatePart(textproto.MIMEHeader{
		"Content-Type":              {"image/png"},
		"Content-ID":                {"<" + id + ">"},
		"Content-Disposition":       {"inline"},
		"Content-Transfer-Encoding": {"base64"},
	})
	if err != nil {
		return fmt.Errorf("create inline image: %w", err)
	}
	const lineBytes = 57
	for len(data) > 0 {
		size := min(lineBytes, len(data))
		if _, err := io.WriteString(part, base64.StdEncoding.EncodeToString(data[:size])+"\r\n"); err != nil {
			return fmt.Errorf("encode inline image: %w", err)
		}
		data = data[size:]
	}
	return nil
}
