package files

import (
	"bytes"
	"crypto/sha256"
	"slices"

	"ovc/backend/internal/domain"
)

type OperatorResource struct {
	Bytes     []byte
	MediaType string
	Extension string
	SHA256    []byte
}

var operatorResourceKinds = kindPolicy{
	allowed:    slices.Concat(audioKinds, officeKinds, []fileKind{kindPDF, kindPlainText}),
	extensions: []string{".mp3", ".m4a", ".ogg", ".wav", ".pdf", ".docx", ".xlsx", ".pptx", ".odt", ".ods", ".odp", ".txt"},
}

func InspectOperatorResource(name string, data []byte) (OperatorResource, error) {
	if len(data) > domain.BankImportResourceMaxBytes {
		return OperatorResource{}, ErrTooLarge
	}
	head := data[:min(len(data), detectionBytes)]
	kind, ok := operatorResourceKinds.detect(head, name)
	if ok && kind == kindM4A {
		kind, ok = detectBrandedKind(head, name)
	}
	if !ok || len(data) == 0 {
		return OperatorResource{}, ErrUnsupported
	}
	if kind.office() {
		if err := inspectContainer(bytes.NewReader(data), int64(len(data)), kind); err != nil {
			return OperatorResource{}, err
		}
	}
	if kind == kindPlainText {
		check := newPlainTextCheck()
		if _, err := check.Write(data); err != nil {
			return OperatorResource{}, err
		}
		if err := check.finish(); err != nil {
			return OperatorResource{}, err
		}
	}
	sum := sha256.Sum256(data)
	return OperatorResource{Bytes: data, MediaType: kind.mediaType(), Extension: ruleOf(kind).extensions[0], SHA256: sum[:]}, nil
}

func OperatorResourceExtension(mediaType string) (string, bool) {
	for _, kind := range operatorResourceKinds.allowed {
		rule := ruleOf(kind)
		if kind.mediaType() == mediaType {
			return rule.extensions[0], true
		}
	}
	return "", false
}
