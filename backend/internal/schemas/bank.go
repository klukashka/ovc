package schemas

import (
	"encoding/json"
	"time"

	"github.com/danielgtaylor/huma/v2"

	"ovc/backend/internal/domain"
)

type BankKind string

const (
	BankShared BankKind = "shared"
	BankOwn    BankKind = "own"
)

type BankSharedFilter struct {
	ExamID string `json:"exam_id" format:"uuid"`
	Part   *int32 `json:"part" nullable:"true"`
	Line   *int32 `json:"line" nullable:"true"`
}

type BankNode struct {
	SharedFilters []BankSharedFilter  `json:"shared_filters,omitempty" nullable:"false"`
	ID            string              `json:"id" format:"uuid"`
	Kind          domain.BankNodeKind `json:"kind" enum:"subject,exam,section,topic"`
	ParentID      *string             `json:"parent_id" format:"uuid" nullable:"true"`
	ExamID        *string             `json:"exam_id" format:"uuid" nullable:"true"`
	Name          string              `json:"name"`
	Retired       bool                `json:"retired"`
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

type BankBookmark struct {
	ID      string `json:"id" format:"uuid"`
	Version int64  `json:"version"`
}

type BankSharedTask struct {
	Bookmark   *BankBookmark          `json:"bookmark,omitempty"`
	Bank       BankKind               `json:"bank" enum:"shared"`
	ID         string                 `json:"id" format:"uuid"`
	SourceName string                 `json:"source_name"`
	Subject    BankNodeName           `json:"subject"`
	Exam       *BankNodeName          `json:"exam"`
	Section    BankNodeName           `json:"section"`
	Topic      BankNodeName           `json:"topic"`
	Part       *int32                 `json:"part" nullable:"true"`
	Line       *int32                 `json:"line" nullable:"true"`
	Blocks     []StudentTemplateBlock `json:"blocks" nullable:"false"`
}

func (BankSharedTask) TransformSchema(_ huma.Registry, schema *huma.Schema) *huma.Schema {
	return nullableReferences(schema, "exam")
}

type BankSearch struct {
	SubjectID *string           `json:"subject_id,omitempty" format:"uuid" nullable:"true" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	ExamID    *string           `json:"exam_id,omitempty" format:"uuid" nullable:"true" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	SectionID *string           `json:"section_id,omitempty" format:"uuid" nullable:"true" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	TopicID   *string           `json:"topic_id,omitempty" format:"uuid" nullable:"true" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	Part      *int32            `json:"part,omitempty" nullable:"true"`
	Line      *int32            `json:"line,omitempty" nullable:"true"`
	BlockType *domain.BlockType `json:"block_type,omitempty" nullable:"true" enum:"instruction,material,single_choice,multiple_choice,short_text,short_number,long_text,file,matching,ordering,cloze,table"`
	Q         *string           `json:"q,omitempty" nullable:"true" maxLength:"1000"`
	Cursor    *string           `json:"cursor,omitempty" nullable:"true" maxLength:"2048"`
}

type BankSharedSearch struct {
	BankSearch
	Collection *string `json:"collection,omitempty" enum:"fipi,ovc,pending"`
	First      *string `json:"first,omitempty" enum:"fipi,ovc"`
}

type BankOwnSearch struct {
	BankSearch
	FolderID *string `json:"folder_id,omitempty" format:"uuid" nullable:"true" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
}

type BankSharedSearchPage struct {
	Items      []BankSharedTask `json:"items" nullable:"false"`
	NextCursor *string          `json:"next_cursor" nullable:"true"`
	Total      int64            `json:"total"`
}

type BankOwnSearchPage struct {
	Items      []BankTask `json:"items" nullable:"false"`
	NextCursor *string    `json:"next_cursor" nullable:"true"`
	Total      int64      `json:"total"`
}

type BankCheck struct {
	BlockID   string    `json:"block_id" maxLength:"64"`
	Parts     *[]string `json:"parts,omitempty" nullable:"false" maxItems:"60"`
	OptionIDs *[]string `json:"option_ids,omitempty" nullable:"false"`
	Text      *string   `json:"text,omitempty" nullable:"false"`
}

type BankCheckResult struct {
	BlockID string                  `json:"block_id"`
	Result  domain.BankCheckOutcome `json:"result" enum:"correct,incorrect"`
}

type BankSolutionOption struct {
	ID      string `json:"id"`
	Correct bool   `json:"correct"`
}

type BankSolutionBlock struct {
	BlockID         string                     `json:"block_id"`
	Options         *[]BankSolutionOption      `json:"options,omitempty"`
	Structure       *domain.StructuredQuestion `json:"structure,omitempty"`
	AcceptedAnswers *[]string                  `json:"accepted_answers,omitempty"`
	Value           *string                    `json:"value,omitempty"`
	Tolerance       *string                    `json:"tolerance,omitempty"`
	Scoring         *domain.ScoringMode        `json:"scoring,omitempty" enum:"all_or_nothing,partial,one_error"`
	Explanation     *string                    `json:"explanation,omitempty"`
}

type BankSolution struct {
	Blocks []BankSolutionBlock `json:"blocks" nullable:"false"`
}

type BankStructureLine struct {
	Part      int32          `json:"part"`
	Line      int32          `json:"line"`
	Topics    []BankNodeName `json:"topics" nullable:"false"`
	Count     int32          `json:"count"`
	Available int32          `json:"available"`
}

type BankExamStructure struct {
	Lines []BankStructureLine `json:"lines" nullable:"false"`
}

type BankPick struct {
	Bank   BankKind `json:"bank" enum:"shared,own"`
	TaskID string   `json:"task_id" format:"uuid" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
}

type BankPicks struct {
	Version int64      `json:"version" minimum:"1"`
	Picks   []BankPick `json:"picks" nullable:"false"`
}

type BankSharedCopy struct {
	Bookmark bool    `json:"bookmark,omitempty"`
	FolderID *string `json:"folder_id" format:"uuid" nullable:"true" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
}

type BankBlockToBank struct {
	Title     string  `json:"title"`
	FolderID  *string `json:"folder_id" format:"uuid" nullable:"true" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	SubjectID string  `json:"subject_id" format:"uuid" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	SectionID string  `json:"section_id" format:"uuid" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	TopicID   string  `json:"topic_id" format:"uuid" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	ExamID    *string `json:"exam_id,omitempty" format:"uuid" nullable:"true" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	Part      *int32  `json:"part,omitempty" nullable:"true"`
	Line      *int32  `json:"line,omitempty" nullable:"true"`
}

type BankWarning struct {
	BlockIDs []string `json:"block_ids" nullable:"false"`
}

type BankBasketTask struct {
	Shared *BankSharedTask
	Own    *BankTask
}

func (t BankBasketTask) MarshalJSON() ([]byte, error) {
	if t.Shared != nil {
		return json.Marshal(t.Shared)
	}
	return json.Marshal(t.Own)
}

func (BankBasketTask) Schema(huma.Registry) *huma.Schema {
	return &huma.Schema{OneOf: []*huma.Schema{{Ref: "#/components/schemas/BankSharedTask"}, {Ref: "#/components/schemas/BankTask"}}}
}

type BankBasketEntry struct {
	ID   string         `json:"id" format:"uuid"`
	Task BankBasketTask `json:"task"`
}

type BankBasket struct {
	Entries []BankBasketEntry `json:"entries" nullable:"false"`
	Dropped int               `json:"dropped"`
}

type BankBasketAddition struct {
	Bank   BankKind `json:"bank" enum:"shared,own"`
	TaskID string   `json:"task_id" format:"uuid" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
}

type BankBasketOrder struct {
	EntryIDs []string `json:"entry_ids" nullable:"false" maxItems:"100"`
}

type BankDrawRow struct {
	TopicID   *string `json:"topic_id,omitempty" format:"uuid" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	ExamID    *string `json:"exam_id,omitempty" format:"uuid" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	SubjectID *string `json:"subject_id,omitempty" format:"uuid" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	Line      *int32  `json:"line,omitempty" minimum:"1" maximum:"40"`
	Count     int     `json:"count" minimum:"1" maximum:"10"`
}

type BankBuild struct {
	Mode      string        `json:"mode" enum:"basket,draw,full"`
	EntryIDs  []string      `json:"entry_ids,omitempty" nullable:"false" maxItems:"100"`
	Rows      []BankDrawRow `json:"rows,omitempty" nullable:"false" maxItems:"40"`
	ExamID    *string       `json:"exam_id,omitempty" format:"uuid" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
	SubjectID *string       `json:"subject_id,omitempty" format:"uuid" pattern:"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"`
}

type BankBuildResult struct {
	Template
	Dropped int `json:"dropped"`
}
