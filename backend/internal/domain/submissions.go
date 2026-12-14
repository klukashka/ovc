package domain

import (
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"
)

const (
	AnswerSavesPerSecond     = 2
	AnswerSavesPerHour       = 3_600
	AnswerSaveSecondWindow   = time.Second
	AnswerSaveHourWindow     = time.Hour
	SubmissionFileBytesCap   = 250_000_000
	AnswerShortTextMaxRunes  = 500
	AnswerNumberMaxRunes     = 64
	AssignmentCountCap       = 100
	HomeworkCleanupBudget    = 20 * time.Second
	HomeworkCleanupBatch     = 500
	PurposeAnswerSavesSecond = RateLimitPurpose("answer_saves_second")
	PurposeAnswerSavesHour   = RateLimitPurpose("answer_saves_hour")
	FeedbackMarksPerHour     = 600
	FeedbackMarkHourWindow   = time.Hour
	PurposeFeedbackMarksHour = RateLimitPurpose("feedback_marks_hour")
	JobHomeworkCleanup       = JobName("homework.cleanup")
	EventSubmissionSubmitted = OutboxKind("submission.submitted")
	EventSubmissionChecked   = OutboxKind("submission.checked")
	AutomaticReviewRevision  = 0
)

func FeedbackNew(reviewShown bool, feedbackVersion, seenVersion *int64) bool {
	if !reviewShown || feedbackVersion == nil {
		return false
	}
	return seenVersion == nil || *seenVersion < *feedbackVersion
}

type SubmissionCloseCause string

const (
	SubmissionCloseCauseEnding         SubmissionCloseCause = "ending"
	SubmissionCloseCauseRemoval        SubmissionCloseCause = "removal"
	SubmissionCloseCauseTutorDeleted   SubmissionCloseCause = "tutor_deleted"
	SubmissionCloseCauseStudentDeleted SubmissionCloseCause = "student_deleted"
	SubmissionCloseCauseStudentPurged  SubmissionCloseCause = "student_purged"
)

var ErrAnswerShapeInvalid = errors.New("the answer value does not fit the question type")

type AnswerValue struct {
	Parts         *[]string `json:"parts,omitempty"`
	OptionIDs     *[]string `json:"option_ids,omitempty"`
	Text          *string   `json:"text,omitempty"`
	AttachmentIDs *[]string `json:"attachment_ids,omitempty"`
}

type AssignmentGroup string

const (
	AssignmentsTodo      AssignmentGroup = "todo"
	AssignmentsSubmitted AssignmentGroup = "submitted"
	AssignmentsChecked   AssignmentGroup = "checked"
	AssignmentsClosed    AssignmentGroup = "closed"
)

func (v AnswerValue) FitsQuestion(block IssueBlock) bool {
	if v.Parts != nil && !block.Type.Structured() {
		return false
	}
	switch block.Type {
	case BlockMatching, BlockOrdering, BlockCloze, BlockTable:
		return v.Parts != nil && v.Text == nil && v.AttachmentIDs == nil && v.OptionIDs == nil && block.ValidParts(*v.Parts)
	case BlockSingleChoice, BlockMultipleChoice:
		return v.OptionIDs != nil && v.Text == nil && v.AttachmentIDs == nil
	case BlockShortText, BlockShortNumber, BlockLongText:
		return v.Text != nil && v.OptionIDs == nil && v.AttachmentIDs == nil
	case BlockFile:
		if v.Text != nil {
			return block.AllowTextAnswer != nil && *block.AllowTextAnswer && v.OptionIDs == nil && v.AttachmentIDs == nil
		}
		return v.AttachmentIDs != nil && v.OptionIDs == nil
	case BlockInstruction, BlockMaterial:
		return false
	}
	return false
}

func (v AnswerValue) Answered() bool {
	switch {
	case v.Parts != nil:
		for _, s := range *v.Parts {
			if s != "" {
				return true
			}
		}
		return false
	case v.OptionIDs != nil:
		return len(*v.OptionIDs) > 0
	case v.Text != nil:
		return *v.Text != ""
	case v.AttachmentIDs != nil:
		return len(*v.AttachmentIDs) > 0
	}
	return false
}

func EditableQuestions(status SubmissionStatus, blocks []IssueBlock) []string {
	editable := []string{}
	for _, block := range blocks {
		if !block.Type.Question() {
			continue
		}
		switch status {
		case SubmissionNotStarted, SubmissionDraft:
			editable = append(editable, block.ID)
		case SubmissionReturned:
			if block.Type.Manual() {
				editable = append(editable, block.ID)
			}
		case SubmissionSubmitted, SubmissionChecked, SubmissionClosed:
		}
	}
	return editable
}

type StoredScore struct {
	Points     int32
	Correct    bool
	Normalised *string
	Version    *NormalisationVersion
}

func ScoreAnswerV1(block IssueBlock, value AnswerValue) (StoredScore, error) {
	if !block.Type.Automatic() || block.Points == nil {
		return StoredScore{}, ErrNotAQuestion
	}
	if value.Answered() && !value.FitsQuestion(block) {
		return StoredScore{}, ErrAnswerShapeInvalid
	}
	points := *block.Points
	switch block.Type {
	case BlockSingleChoice:
		correct := correctOptions(block)
		if len(correct) != 1 {
			return StoredScore{}, ErrAnswerKeyInvalid
		}
		score, err := ScoreSingleChoice(points, correct[0], optionsOf(value))
		return StoredScore{Points: score.Points, Correct: score.Correct}, err
	case BlockMultipleChoice:
		if block.Scoring == nil {
			return StoredScore{}, ErrAnswerKeyInvalid
		}
		score, err := ScoreMultipleChoice(points, *block.Scoring, correctOptions(block), optionsOf(value))
		return StoredScore{Points: score.Points, Correct: score.Correct}, err
	case BlockMatching, BlockOrdering, BlockCloze, BlockTable:
		if !block.validStructure() {
			return StoredScore{}, ErrAnswerKeyInvalid
		}
		var parts []string
		if value.Parts != nil {
			parts = *value.Parts
		}
		if block.Structure.PairCredit {
			return scoreIntegerPair(block.Structure.Keys, parts)
		}
		if block.Structure.DecimalPair {
			return scoreDecimalPair(block, parts)
		}
		for _, key := range block.Structure.Keys {
			if !block.Structure.validDigit(key) {
				return StoredScore{}, ErrAnswerKeyInvalid
			}
		}
		if block.Structure.DigitMax != nil && len(parts) > 0 && !block.ValidParts(parts) {
			return StoredScore{}, ErrAnswerShapeInvalid
		}
		score, err := ScorePartsV1(points, block.Structure.Scale, block.Structure.Keys, parts)
		if block.Structure.RequireComplete {
			for _, part := range parts {
				if part == "" {
					score.Points = 0
					break
				}
			}
		}
		return StoredScore{Points: score.Points, Correct: score.Correct}, err
	case BlockShortText:
		if block.AcceptedAnswers == nil {
			return StoredScore{}, ErrAnswerKeyInvalid
		}
		text := textOf(value)
		score, err := scoreTextProfile(points, *block.AcceptedAnswers, text, block.ComparisonProfile)
		normalised := string(NormaliseTextV1(text))
		version := NormalisationVersion1
		return StoredScore{Points: score.Points, Correct: score.Correct, Normalised: &normalised, Version: &version}, err
	case BlockShortNumber:
		if block.Value == nil || block.Tolerance == nil {
			return StoredScore{}, ErrAnswerKeyInvalid
		}
		text := textOf(value)
		score, err := ScoreShortNumber(points, *block.Value, *block.Tolerance, text)
		version := NormalisationVersion1
		return StoredScore{Points: score.Points, Correct: score.Correct, Normalised: parsedNumberV1(text), Version: &version}, err
	case BlockInstruction, BlockMaterial, BlockLongText, BlockFile:
	}
	return StoredScore{}, ErrNotAQuestion
}

func parsedNumberV1(text string) *string {
	parsed, err := ParseNumberV1(text)
	if err != nil {
		return nil
	}
	compact := strings.ReplaceAll(string(NormaliseTextV1(text)), " ", "")
	digits := 0
	if index := strings.IndexAny(compact, ".,"); index >= 0 {
		digits = len(compact) - index - 1
	}
	form := parsed.FloatString(digits)
	return &form
}

func correctOptions(block IssueBlock) []string {
	var correct []string
	if block.Options == nil {
		return correct
	}
	for _, option := range *block.Options {
		if option.Correct != nil && *option.Correct {
			correct = append(correct, option.ID)
		}
	}
	return correct
}

func optionsOf(value AnswerValue) []string {
	if value.OptionIDs == nil {
		return nil
	}
	return *value.OptionIDs
}

func textOf(value AnswerValue) string {
	if value.Text == nil {
		return ""
	}
	return *value.Text
}

type SubmittedPayload struct {
	Submission        string `json:"submission"`
	SubmittedAtMicros int64  `json:"submitted_at_micros"`
}

type SubmissionCheckedPayload struct {
	Submission string `json:"submission"`
	Revision   int32  `json:"revision"`
}

func SubmittedKey(submission SubmissionID, submittedAt time.Time) string {
	return fmt.Sprintf("%s:%s:%d", EventSubmissionSubmitted, hex.EncodeToString(submission[:]), submittedAt.UnixMicro())
}

func SubmissionCheckedKey(submission SubmissionID, revision int32) string {
	return fmt.Sprintf("%s:%s:%d", EventSubmissionChecked, hex.EncodeToString(submission[:]), revision)
}

type HomeworkCleanupCounts struct {
	IssuesErased        int64
	SubmissionsReleased int64
	ReferencesRemoved   int64
}
