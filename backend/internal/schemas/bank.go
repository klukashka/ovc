package schemas

import (
	"time"

	"github.com/danielgtaylor/huma/v2"

	"ovc/backend/internal/domain"
)

type BankKind string

const BankOwn BankKind = "own"

type BankNode struct {
	ID       string              `json:"id" format:"uuid"`
	Kind     domain.BankNodeKind `json:"kind" enum:"subject,exam,section,topic"`
	ParentID *string             `json:"parent_id" format:"uuid" nullable:"true"`
	ExamID   *string             `json:"exam_id" format:"uuid" nullable:"true"`
	Name     string              `json:"name"`
	Retired  bool                `json:"retired"`
}

type BankNodeList struct {
	Nodes []BankNode `json:"nodes" nullable:"false"`
}

type BankNodeName struct {
	ID   string `json:"id" format:"uuid"`
	Name string `json:"name"`
}

type BankTask struct {
	Bank          BankKind          `json:"bank" enum:"own"`
	ID            string            `json:"id" format:"uuid"`
	Title         string            `json:"title"`
	FolderID      *string           `json:"folder_id" format:"uuid" nullable:"true"`
	Version       int64             `json:"version"`
	Subject       BankNodeName      `json:"subject"`
	Exam          *BankNodeName     `json:"exam"`
	Section       BankNodeName      `json:"section"`
	Topic         BankNodeName      `json:"topic"`
	Part          *int32            `json:"part" nullable:"true"`
	Line          *int32            `json:"line" nullable:"true"`
	Blocks        []TemplateBlock   `json:"blocks" nullable:"false"`
	SourceNames   []string          `json:"source_names" nullable:"false"`
	Ready         bool              `json:"ready"`
	Problems      []TemplateProblem `json:"problems" nullable:"false"`
	QuestionCount int32             `json:"question_count"`
	MaxPoints     int32             `json:"max_points"`
	CreatedAt     time.Time         `json:"created_at"`
	UpdatedAt     time.Time         `json:"updated_at"`
}

func (BankTask) TransformSchema(_ huma.Registry, schema *huma.Schema) *huma.Schema {
	return nullableReferences(schema, "exam")
}

type NewBankTask struct {
	Title     string               `json:"title"`
	FolderID  *string              `json:"folder_id" format:"uuid" nullable:"true" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	SubjectID string               `json:"subject_id" format:"uuid" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	SectionID string               `json:"section_id" format:"uuid" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	TopicID   string               `json:"topic_id" format:"uuid" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	ExamID    *string              `json:"exam_id,omitempty" format:"uuid" nullable:"true" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	Part      *int32               `json:"part,omitempty" nullable:"true"`
	Line      *int32               `json:"line,omitempty" nullable:"true"`
	Blocks    []TemplateBlockInput `json:"blocks" nullable:"false"`
}

type BankTaskSave struct {
	Title     string               `json:"title"`
	FolderID  *string              `json:"folder_id" format:"uuid" nullable:"true" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	SubjectID string               `json:"subject_id" format:"uuid" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	SectionID string               `json:"section_id" format:"uuid" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	TopicID   string               `json:"topic_id" format:"uuid" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	ExamID    *string              `json:"exam_id,omitempty" format:"uuid" nullable:"true" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	Part      *int32               `json:"part,omitempty" nullable:"true"`
	Line      *int32               `json:"line,omitempty" nullable:"true"`
	Blocks    []TemplateBlockInput `json:"blocks" nullable:"false"`
	Version   int64                `json:"version" minimum:"1"`
	SaveID    string               `json:"save_id" format:"uuid" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
}

type BankTaskMove struct {
	FolderID *string `json:"folder_id" format:"uuid" nullable:"true" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	Version  int64   `json:"version" minimum:"1"`
}

type BankTaskDuplicate struct {
	Title    string  `json:"title"`
	FolderID *string `json:"folder_id" format:"uuid" nullable:"true" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
}
