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
	video:      true,
	allowed:    slices.Concat(audioKinds, officeKinds, []fileKind{kindPDF, kindPlainText}),
	extensions: []string{".mp3", ".m4a", ".ogg", ".wav", ".pdf", ".docx", ".xlsx", ".pptx", ".odt", ".ods", ".odp", ".txt"},
}

func InspectOperatorResource(name string, data []byte) (OperatorResource, error) {
	if len(data) > domain.BankImportResourceMaxBytes {
		return OperatorResource{}, ErrTooLarge
	}
	kind, ok := operatorResourceKinds.detect(data[:min(len(data), detectionBytes)], name)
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
