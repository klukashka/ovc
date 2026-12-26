package boards

import (
	"bytes"
	"encoding/json"
	"math"
	"slices"
	"strings"
)

func ValidateEditableSnapshot(data []byte) error {
	if err := validateEnvelope(data); err != nil {
		return err
	}
	var snapshot struct {
		Pages []struct {
			Content json.RawMessage `json:"content"`
		} `json:"pages"`
	}
	if json.Unmarshal(data, &snapshot) != nil {
		return ErrInvalidSnapshot
	}
	for _, page := range snapshot.Pages {
		if !editablePage(page.Content) {
			return ErrInvalidSnapshot
		}
	}
	return nil
}

func editablePage(raw json.RawMessage) bool {
	payload := exactObject(raw, []string{"shapes", "rootShapeIds", "assets"})
	if len(payload) != 3 || string(payload["assets"]) != "[]" {
		return false
	}
	var shapes []json.RawMessage
	var roots []string
	if json.Unmarshal(payload["shapes"], &shapes) != nil || shapes == nil ||
		json.Unmarshal(payload["rootShapeIds"], &roots) != nil || roots == nil || len(roots) != len(shapes) {
		return false
	}
	seen := make(map[string]struct{}, len(shapes))
	for _, shape := range shapes {
		id, valid := editableShape(shape)
		if !valid {
			return false
		}
		if _, duplicate := seen[id]; duplicate {
			return false
		}
		seen[id] = struct{}{}
	}
	for _, root := range roots {
		if _, exists := seen[root]; !exists {
			return false
		}
		delete(seen, root)
	}
	return true
}

func editableShape(raw json.RawMessage) (string, bool) {
	shape := exactObject(raw, []string{
		"id", "typeName", "type", "parentId", "x", "y", "rotation", "opacity", "index", "isLocked", "meta", "props",
	})
	if len(shape) != 12 || string(shape["typeName"]) != `"shape"` ||
		!bytes.Equal(bytes.TrimSpace(shape["meta"]), []byte("{}")) {
		return "", false
	}
	id, kind, parent := stringField(shape["id"]), stringField(shape["type"]), stringField(shape["parentId"])
	if !strings.HasPrefix(id, "shape:") || len(id) > 160 || !strings.HasPrefix(parent, "page:") || len(parent) > 160 ||
		stringField(shape["index"]) == "" || !numberField(shape["x"]) || !numberField(shape["y"]) ||
		!numberField(shape["rotation"]) || !numberField(shape["opacity"]) || !booleanField(shape["isLocked"]) {
		return "", false
	}
	return id, editableProperties(kind, shape["props"])
}

func editableProperties(shape string, raw json.RawMessage) bool {
	var keys []string
	switch shape {
	case "text":
		keys = []string{"color", "size", "font", "align", "w", "text", "scale", "autoSize"}
	case "geo":
		keys = []string{"geo", "labelColor", "color", "fill", "dash", "size", "font", "align", "verticalAlign", "url", "w", "h", "growY", "text"}
	case "draw":
		keys = []string{"color", "fill", "dash", "size", "segments", "isComplete", "isClosed", "isPen"}
	default:
		return false
	}
	props := exactObject(raw, keys)
	if len(props) != len(keys) {
		return false
	}
	for name, value := range props {
		switch name {
		case "text":
			if len(value) == 0 || value[0] != '"' {
				return false
			}
		case "color", "fill", "dash", "size", "font", "align", "geo", "labelColor", "verticalAlign":
			if label := stringField(value); label == "" || len(label) > 40 || strings.ContainsAny(label, ":;(){}") {
				return false
			}
		case "w", "h", "growY", "scale":
			if !numberField(value) {
				return false
			}
		case "autoSize", "isComplete", "isClosed", "isPen":
			if !booleanField(value) {
				return false
			}
		case "url":
			if string(value) != `""` {
				return false
			}
		case "segments":
			if !editableSegments(value) {
				return false
			}
		}
	}
	return true
}

func editableSegments(data json.RawMessage) bool {
	var segments []json.RawMessage
	if json.Unmarshal(data, &segments) != nil || segments == nil {
		return false
	}
	for _, raw := range segments {
		segment := exactObject(raw, []string{"type", "points"})
		kind := stringField(segment["type"])
		if len(segment) != 2 || (kind != "free" && kind != "straight") {
			return false
		}
		var points []json.RawMessage
		if json.Unmarshal(segment["points"], &points) != nil || points == nil {
			return false
		}
		for _, rawPoint := range points {
			point := exactObject(rawPoint, []string{"x", "y", "z"})
			if !numberField(point["x"]) || !numberField(point["y"]) || (point["z"] != nil && !numberField(point["z"])) {
				return false
			}
		}
	}
	return true
}

func exactObject(raw json.RawMessage, fields []string) map[string]json.RawMessage {
	decoder := json.NewDecoder(bytes.NewReader(raw))
	if !readDelimiter(decoder, '{') {
		return nil
	}
	result := make(map[string]json.RawMessage, len(fields))
	for decoder.More() {
		token, err := decoder.Token()
		name, valid := token.(string)
		if err != nil || !valid || !slices.Contains(fields, name) || result[name] != nil {
			return nil
		}
		var value json.RawMessage
		if decoder.Decode(&value) != nil {
			return nil
		}
		result[name] = value
	}
	if !readDelimiter(decoder, '}') {
		return nil
	}
	return result
}

func stringField(value json.RawMessage) string {
	var text string
	if json.Unmarshal(value, &text) != nil {
		return ""
	}
	return text
}

func numberField(value json.RawMessage) bool {
	var number float64
	return len(value) > 0 && string(value) != "null" && json.Unmarshal(value, &number) == nil && math.Abs(number) <= 1e9
}

func booleanField(value json.RawMessage) bool {
	return string(value) == "true" || string(value) == "false"
}
