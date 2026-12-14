package bankimport

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"slices"
	"strings"
	"unicode/utf8"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/services/files"
)

type importLine struct {
	SourceKey  string        `json:"source_key"`
	SourceName string        `json:"source_name"`
	Subject    string        `json:"subject"`
	Exam       *string       `json:"exam"`
	Section    string        `json:"section"`
	Topic      string        `json:"topic"`
	Part       *int32        `json:"part"`
	Line       *int32        `json:"line"`
	Blocks     []importBlock `json:"blocks"`
}

type importBlock struct {
	ID                string                     `json:"id"`
	Type              domain.BlockType           `json:"type"`
	Text              *string                    `json:"text,omitempty"`
	MaterialID        *string                    `json:"material_id,omitempty"`
	Prompt            *string                    `json:"prompt,omitempty"`
	Resources         []string                   `json:"resources,omitempty"`
	ImageIDs          *[]importPicture           `json:"image_ids,omitempty"`
	Options           *[]domain.TemplateOption   `json:"options,omitempty"`
	Scoring           *domain.ScoringMode        `json:"scoring,omitempty"`
	Structure         *domain.StructuredQuestion `json:"structure,omitempty"`
	ComparisonProfile *domain.ComparisonProfile  `json:"comparison_profile,omitempty" enum:"es_exam_v1,fr_exam_v1"`
	AcceptedAnswers   *[]string                  `json:"accepted_answers,omitempty"`
	Value             *string                    `json:"value,omitempty"`
	Tolerance         *string                    `json:"tolerance,omitempty"`
	MaxLength         *int32                     `json:"max_length,omitempty"`
	AllowedKinds      *[]domain.AnswerFileKind   `json:"allowed_kinds,omitempty"`
	AllowedExtensions *[]string                  `json:"allowed_extensions,omitempty"`
	MaxFiles          *int32                     `json:"max_files,omitempty"`
	AllowTextAnswer   *bool                      `json:"allow_text_answer,omitempty"`
	Points            *int32                     `json:"points,omitempty"`
	Explanation       *string                    `json:"explanation,omitempty"`
}

type importPicture struct {
	Picture string `json:"picture"`
}

type linePicture struct {
	inspected files.OperatorPicture
	position  int32
	temporary string
}

type preparedLine struct {
	sourceKey  string
	sourceName string
	slugs      placeSlugs
	blocks     []domain.TemplateBlock
	pictures   []linePicture
}

type placeSlugs struct {
	subject string
	exam    *string
	section string
	topic   string
	part    *int32
	line    *int32
}

type skip struct {
	reason domain.BankImportSkip
}

func (s skip) Error() string {
	return "the import line is skipped: " + string(s.reason)
}

func skipped(reason domain.BankImportSkip) error {
	return skip{reason: reason}
}

func readLine(reader *bufio.Reader, limit int) ([]byte, bool, error) {
	var line []byte
	tooLong := false
	for {
		chunk, err := reader.ReadSlice('\n')
		if !tooLong {
			if len(line)+len(chunk) > limit+len("\r\n") {
				tooLong, line = true, nil
			} else {
				line = append(line, chunk...)
			}
		}
		switch {
		case errors.Is(err, bufio.ErrBufferFull):
			continue
		case errors.Is(err, io.EOF):
			if len(line) == 0 && !tooLong {
				return nil, false, io.EOF
			}
		case err != nil:
			return nil, false, err
		}
		trimmed := bytes.TrimSuffix(bytes.TrimSuffix(line, []byte("\n")), []byte("\r"))
		return trimmed, tooLong || len(trimmed) > limit, nil
	}
}

func parseLine(raw []byte) (importLine, error) {
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	var parsed importLine
	if !utf8.Valid(raw) || decoder.Decode(&parsed) != nil || decoder.More() {
		return importLine{}, skipped(domain.BankSkipMalformed)
	}
	return parsed, nil
}

func (s *Service) prepare(raw []byte, folder *pictureFolder) (preparedLine, error) {
	parsed, err := parseLine(raw)
	if err != nil {
		return preparedLine{}, err
	}
	if !domain.ValidBankSourceKey(parsed.SourceKey) {
		return preparedLine{}, skipped(domain.BankSkipSourceKey)
	}
	if err := checkSourceName(parsed.SourceName); err != nil {
		return preparedLine{}, err
	}
	if lineHasMarkup(parsed) {
		return preparedLine{}, skipped(domain.BankSkipMarkup)
	}
	for _, block := range parsed.Blocks {
		if !domain.BankImportBlockTypeAllowed(block.Type) {
			return preparedLine{}, skipped(domain.BankSkipAnswerType)
		}
		if len(block.Resources) > domain.BankImportBlockResourceLimit || (block.ImageIDs != nil && len(*block.ImageIDs) > domain.TemplateMaxImages) {
			return preparedLine{}, skipped(domain.BankSkipBlocks)
		}
	}
	if issues := domain.CheckBankBlockCount(len(parsed.Blocks)); len(issues) > 0 {
		return preparedLine{}, skipped(domain.BankSkipBlocks)
	}
	pictures, temporaries, err := s.readPromptFiles(parsed.Blocks, folder)
	if err != nil {
		return preparedLine{}, err
	}
	blocks, err := checkedBlocks(parsed.Blocks, temporaries)
	if err != nil {
		return preparedLine{}, err
	}
	return preparedLine{
		sourceKey: parsed.SourceKey, sourceName: parsed.SourceName, blocks: blocks, pictures: pictures,
		slugs: placeSlugs{subject: parsed.Subject, exam: parsed.Exam, section: parsed.Section, topic: parsed.Topic, part: parsed.Part, line: parsed.Line},
	}, nil
}

func checkSourceName(name string) error {
	switch runes := utf8.RuneCountInString(name); {
	case strings.TrimSpace(name) == "" || strings.ContainsFunc(name, domain.ControlOrFormat):
		return skipped(domain.BankSkipMalformed)
	case runes > domain.BankSourceNameMaxRunes:
		return skipped(domain.BankSkipFieldTooLong)
	}
	return nil
}

func lineHasMarkup(parsed importLine) bool {
	texts := []string{parsed.SourceName}
	for _, block := range parsed.Blocks {
		for _, text := range []*string{block.Text, block.Prompt, block.Explanation, block.Value, block.Tolerance} {
			if text != nil {
				texts = append(texts, *text)
			}
		}
		if block.Options != nil {
			for _, option := range *block.Options {
				texts = append(texts, option.Text)
			}
		}
		if block.Structure != nil {
			texts = append(texts, block.Structure.Labels...)
			texts = append(texts, block.Structure.Keys...)
		}
		if block.AcceptedAnswers != nil {
			texts = append(texts, *block.AcceptedAnswers...)
		}
	}
	return slices.ContainsFunc(texts, domain.ContainsTagLikeMarkup)
}

func (s *Service) readPromptFiles(blocks []importBlock, folder *pictureFolder) ([]linePicture, map[string]string, error) {
	var pictures []linePicture
	temporaries := map[string]string{}
	bySum := map[string]string{}
	position := int32(0)
	issued := uint32(0)
	for _, block := range blocks {
		if block.ImageIDs == nil {
			continue
		}
		for _, reference := range *block.ImageIDs {
			if _, known := temporaries[reference.Picture]; known {
				continue
			}
			data, reason, found := folder.read(reference.Picture)
			if !found {
				return nil, nil, skipped(reason)
			}
			inspected, err := files.InspectOperatorPicture(reference.Picture, data)
			switch {
			case errors.Is(err, files.ErrTooLarge):
				return nil, nil, skipped(domain.BankSkipPictureLarge)
			case err != nil:
				return nil, nil, skipped(domain.BankSkipPictureType)
			}
			sum := hex.EncodeToString(inspected.SHA256)
			temporary, seen := bySum[sum]
			if !seen {
				issued++
				temporary = temporaryID(issued)
				bySum[sum] = temporary
				position++
				pictures = append(pictures, linePicture{inspected: inspected, position: position, temporary: temporary})
			}
			temporaries[reference.Picture] = temporary
		}
	}
	resources, err := folder.readResources(blocks)
	if err != nil {
		return nil, nil, err
	}
	position = 0
	for i, group := range resources {
		for j, resource := range group {
			name := blocks[i].Resources[j]
			sum := hex.EncodeToString(resource.SHA256)
			temporary, seen := bySum[sum]
			if previous, known := temporaries[name]; known && previous != temporary {
				return nil, nil, skipped(domain.BankSkipPictureName)
			}
			if !seen {
				issued++
				temporary = temporaryID(issued)
				bySum[sum] = temporary
				position++
				inspected := files.OperatorPicture{
					Bytes: resource.Bytes, MediaType: resource.MediaType, Extension: resource.Extension, SHA256: resource.SHA256,
				}
				pictures = append(pictures, linePicture{inspected: inspected, position: position, temporary: temporary})
			}
			temporaries[name] = temporary
		}
	}
	return pictures, temporaries, nil
}

func temporaryID(index uint32) string {
	var id domain.AttachmentID
	id[6], id[8] = 0x40, 0x80
	binary.BigEndian.PutUint32(id[12:], index)
	return id.String()
}

func checkedBlocks(parsed []importBlock, temporaries map[string]string) ([]domain.TemplateBlock, error) {
	blocks := make([]domain.TemplateBlock, 0, len(parsed))
	for _, block := range parsed {
		converted := domain.TemplateBlock{
			ID: block.ID, Type: block.Type, Text: block.Text, MaterialID: block.MaterialID, Prompt: block.Prompt, Options: block.Options,
			Scoring: block.Scoring, Structure: block.Structure, ComparisonProfile: block.ComparisonProfile, AcceptedAnswers: block.AcceptedAnswers, Value: block.Value, Tolerance: block.Tolerance,
			MaxLength: block.MaxLength, AllowedKinds: block.AllowedKinds, MaxFiles: block.MaxFiles,
			AllowedExtensions: block.AllowedExtensions, AllowTextAnswer: block.AllowTextAnswer, Points: block.Points, Explanation: block.Explanation,
		}
		if block.ImageIDs != nil {
			images := make([]string, 0, len(*block.ImageIDs))
			for _, reference := range *block.ImageIDs {
				images = append(images, temporaries[reference.Picture])
			}
			converted.ImageIDs = &images
		}
		if len(block.Resources) > 0 {
			resources := make([]string, 0, len(block.Resources))
			for _, name := range block.Resources {
				resources = append(resources, temporaries[name])
			}
			converted.ResourceIDs = &resources
		}
		blocks = append(blocks, converted)
	}
	checked, issues := domain.CheckTemplateBlocks(blocks)
	if len(issues) > 0 {
		for _, issue := range issues {
			if issue.Code == domain.FieldTooLong {
				return nil, skipped(domain.BankSkipFieldTooLong)
			}
		}
		return nil, skipped(domain.BankSkipBlocks)
	}
	if len(domain.TemplateProblems(checked.Blocks)) > 0 {
		return nil, skipped(domain.BankSkipBlocks)
	}
	return checked.Blocks, nil
}

func withFileIDs(blocks []domain.TemplateBlock, ids map[string]string) []domain.TemplateBlock {
	replace := func(input *[]string) *[]string {
		if input == nil {
			return nil
		}
		named := make([]string, 0, len(*input))
		for _, temporary := range *input {
			named = append(named, ids[temporary])
		}
		return &named
	}
	replaced := make([]domain.TemplateBlock, 0, len(blocks))
	for _, block := range blocks {
		block.ImageIDs = replace(block.ImageIDs)
		block.ResourceIDs = replace(block.ResourceIDs)
		replaced = append(replaced, block)
	}
	return replaced
}

type digestDocument struct {
	SourceName string                 `json:"source_name"`
	Place      []string               `json:"place"`
	Part       *int32                 `json:"part"`
	Line       *int32                 `json:"line"`
	Blocks     []domain.TemplateBlock `json:"blocks"`
}

func digestOf(line preparedLine, place domain.BankPlace) ([]byte, error) {
	sums := make(map[string]string, len(line.pictures))
	for _, picture := range line.pictures {
		sums[picture.temporary] = "sha256:" + hex.EncodeToString(picture.inspected.SHA256)
	}
	nodes := make([]string, 0, len(place.Nodes()))
	for _, node := range place.Nodes() {
		nodes = append(nodes, node.String())
	}
	encoded, err := json.Marshal(digestDocument{
		SourceName: line.sourceName, Place: nodes, Part: place.Part, Line: place.Line, Blocks: withFileIDs(line.blocks, sums),
	})
	if err != nil {
		return nil, err
	}
	sum := sha256.Sum256(encoded)
	return sum[:], nil
}
