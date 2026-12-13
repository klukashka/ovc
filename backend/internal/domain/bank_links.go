package domain

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"
)

type BankLinkItemKind string

const (
	BankLinkTemplate BankLinkItemKind = "template"
	BankLinkBankTask BankLinkItemKind = "bank_task"
)

const (
	BankLinkWindow                 = 30 * 24 * time.Hour
	BankLinkExpiryBatch            = 500
	BankLinkExpiryRounds           = 20
	BankPicksMax                   = 20
	BankCopyMaxBlockBytes          = 1 << 20
	JobBankLinkExpiry      JobName = "bank.link_expiry"
	BankCopySourceShared           = "shared"
	BankCopySourceOwn              = "own"
	BankCopyTargetTemplate         = "template"
	BankCopyTargetBank             = "bank"
)

type BankLinkFrom struct {
	Block string
	From  string
}

type BankCopyKey struct {
	Parts           *[]string `json:"parts,omitempty"`
	AcceptedAnswers *[]string `json:"accepted_answers,omitempty"`
	OptionIDs       *[]string `json:"option_ids,omitempty"`
	Tolerance       *string   `json:"tolerance,omitempty"`
	Value           *string   `json:"value,omitempty"`
}

func BankCopyKeyOf(block TemplateBlock) (BankCopyKey, bool) {
	switch block.Type {
	case BlockSingleChoice, BlockMultipleChoice:
		correct := correctOptions(IssueBlock{TemplateBlock: block})
		if len(correct) == 0 {
			return BankCopyKey{}, false
		}
		slices.Sort(correct)
		return BankCopyKey{OptionIDs: &correct}, true
	case BlockMatching, BlockOrdering, BlockCloze, BlockTable:
		if block.Structure == nil {
			return BankCopyKey{}, false
		}
		parts := slices.Clone(block.Structure.Keys)
		return BankCopyKey{Parts: &parts}, true
	case BlockShortText:
		if block.AcceptedAnswers == nil || len(*block.AcceptedAnswers) == 0 {
			return BankCopyKey{}, false
		}
		answers := slices.Clone(*block.AcceptedAnswers)
		return BankCopyKey{AcceptedAnswers: &answers}, true
	case BlockShortNumber:
		if block.Value == nil || block.Tolerance == nil {
			return BankCopyKey{}, false
		}
		value, tolerance := *block.Value, *block.Tolerance
		return BankCopyKey{Value: &value, Tolerance: &tolerance}, true
	case BlockInstruction, BlockMaterial, BlockLongText, BlockFile:
	}
	return BankCopyKey{}, false
}

func (k BankCopyKey) Canonical() ([]byte, error) {
	encoded, err := json.Marshal(k)
	if err != nil {
		return nil, fmt.Errorf("encode a bank copy key: %w", err)
	}
	return encoded, nil
}

func (k BankCopyKey) Fingerprint() ([]byte, error) {
	canonical, err := k.Canonical()
	if err != nil {
		return nil, err
	}
	sum := sha256.Sum256(canonical)
	return sum[:], nil
}

func (k BankCopyKey) Remapped(options map[string]string) BankCopyKey {
	if k.OptionIDs == nil {
		return k
	}
	mapped := make([]string, 0, len(*k.OptionIDs))
	for _, option := range *k.OptionIDs {
		if renamed, found := options[option]; found {
			mapped = append(mapped, renamed)
		}
	}
	slices.Sort(mapped)
	k.OptionIDs = &mapped
	return k
}

func BankKeyEarnsPoints(block TemplateBlock, key BankCopyKey, fingerprint []byte) (bool, error) {
	if !block.Type.Automatic() {
		return false, nil
	}
	if current, found := BankCopyKeyOf(block); found {
		currentFingerprint, err := current.Fingerprint()
		if err != nil {
			return false, err
		}
		if slices.Equal(currentFingerprint, fingerprint) {
			return true, nil
		}
	}
	for _, answer := range key.answersFor(block) {
		score, err := ScoreAnswerV1(IssueBlock{TemplateBlock: block}, answer)
		if errors.Is(err, ErrAnswerKeyInvalid) || errors.Is(err, ErrNotAQuestion) || errors.Is(err, ErrAnswerShapeInvalid) {
			continue
		}
		if err != nil {
			return false, err
		}
		if score.Points > 0 {
			return true, nil
		}
	}
	return false, nil
}

func (k BankCopyKey) answersFor(block TemplateBlock) []AnswerValue {
	switch block.Type {
	case BlockSingleChoice, BlockMultipleChoice:
		if k.OptionIDs == nil || block.Options == nil {
			return nil
		}
		present := make([]string, 0, len(*k.OptionIDs))
		for _, option := range *k.OptionIDs {
			if slices.ContainsFunc(*block.Options, func(candidate TemplateOption) bool { return candidate.ID == option }) {
				present = append(present, option)
			}
		}
		if len(present) == 0 {
			return nil
		}
		return []AnswerValue{{OptionIDs: &present}}
	case BlockMatching, BlockOrdering, BlockCloze, BlockTable:
		if k.Parts == nil {
			return nil
		}
		return []AnswerValue{{Parts: k.Parts}}
	case BlockShortText:
		if k.AcceptedAnswers == nil {
			return nil
		}
		answers := make([]AnswerValue, 0, len(*k.AcceptedAnswers))
		for _, accepted := range *k.AcceptedAnswers {
			text := accepted
			answers = append(answers, AnswerValue{Text: &text})
		}
		return answers
	case BlockShortNumber:
		if k.Value == nil {
			return nil
		}
		value := *k.Value
		return []AnswerValue{{Text: &value}}
	case BlockInstruction, BlockMaterial, BlockLongText, BlockFile:
	}
	return nil
}
