package library

import (
	"context"
	"time"

	"ovc/backend/internal/domain"
)

type StudentFile struct {
	Attachment domain.AttachmentID
	Filename   string
	MediaType  string
	SizeBytes  int64
	Width      *int32
	Height     *int32
	URL        string
	ExpiresAt  time.Time
}

type StudentMaterial struct {
	Title string
	File  StudentFile
}

type StudentOption struct {
	ID   string
	Text string
}

type StudentBlock struct {
	Structure         *domain.StructuredView
	ID                string
	Type              domain.BlockType
	Text              *string
	Prompt            *string
	Options           []StudentOption
	MaxLength         *int32
	AllowedKinds      []domain.AnswerFileKind
	AllowedExtensions *[]string
	MaxFiles          *int32
	AllowTextAnswer   *bool
	Material          *StudentMaterial
	Images            []StudentFile
	Resources         []StudentFile
}

type StudentTemplate struct {
	Title  string
	Blocks []StudentBlock
}

func (s *Service) StudentView(ctx context.Context, tutor domain.UserID, id domain.TemplateID) (StudentTemplate, error) {
	template, err := s.Template(ctx, tutor, id)
	if err != nil {
		return StudentTemplate{}, err
	}
	return StudentTemplate{Title: template.Title, Blocks: StudentBlocks(template.Blocks)}, nil
}

func StudentBlocks(blocks []TemplateBlock) []StudentBlock {
	student := make([]StudentBlock, 0, len(blocks))
	for _, block := range blocks {
		student = append(student, studentBlockOf(block))
	}
	return student
}

func studentBlockOf(block TemplateBlock) StudentBlock {
	student := StudentBlock{ID: block.ID, Type: block.Type}
	for _, resource := range block.Resources {
		student.Resources = append(student.Resources, studentFileOf(resource))
	}
	switch block.Type {
	case domain.BlockInstruction:
		student.Text = emptyWhenMissing(block.Text)
	case domain.BlockMaterial:
		if block.Material != nil {
			student.Material = &StudentMaterial{Title: block.Material.Title, File: studentFileOf(block.Material.File)}
		}
	case domain.BlockSingleChoice, domain.BlockMultipleChoice:
		studentQuestion(&student, block)
		student.Options = []StudentOption{}
		if block.Options != nil {
			for _, option := range *block.Options {
				student.Options = append(student.Options, StudentOption{ID: option.ID, Text: option.Text})
			}
		}
	case domain.BlockMatching, domain.BlockOrdering, domain.BlockCloze, domain.BlockTable:
		studentQuestion(&student, block)
		student.Structure = block.StructuredView()
	case domain.BlockShortText, domain.BlockShortNumber:
		studentQuestion(&student, block)
	case domain.BlockLongText:
		studentQuestion(&student, block)
		student.MaxLength = block.MaxLength
	case domain.BlockFile:
		studentQuestion(&student, block)
		student.MaxFiles = block.MaxFiles
		student.AllowTextAnswer = block.AllowTextAnswer
		if block.AllowedKinds != nil {
			student.AllowedKinds = *block.AllowedKinds
			student.AllowedExtensions = block.AllowedExtensions
		}
	}
	return student
}

func studentQuestion(student *StudentBlock, block TemplateBlock) {
	student.Prompt = emptyWhenMissing(block.Prompt)
	student.Images = make([]StudentFile, 0, len(block.Images))
	for _, image := range block.Images {
		student.Images = append(student.Images, studentFileOf(image))
	}
}

func studentFileOf(file TemplateFile) StudentFile {
	return StudentFile(file)
}

func emptyWhenMissing(text *string) *string {
	if text != nil {
		return text
	}
	empty := ""
	return &empty
}
