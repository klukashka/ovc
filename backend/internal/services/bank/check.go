package bank

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"unicode/utf8"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/library"
)

const (
	fieldCheckBlock   = "body.block_id"
	fieldCheckOptions = "body.option_ids"
	fieldCheckText    = "body.text"
)

var errSharedKeyUnscorable = errors.New("a listed shared task holds an automatic block it cannot score")

type CheckRequest struct {
	Parts     *[]string
	Block     string
	OptionIDs *[]string
	Text      *string
}

type CheckResult struct {
	Block   string
	Outcome domain.BankCheckOutcome
}

type SolutionOption struct {
	ID      string
	Correct bool
}

type SolutionBlock struct {
	Structure       *domain.StructuredQuestion
	ID              string
	Options         []SolutionOption
	AcceptedAnswers *[]string
	Value           *string
	Tolerance       *string
	Scoring         *domain.ScoringMode
	Explanation     *string
}

type Solution struct {
	Blocks []SolutionBlock
}

func checkShape(request CheckRequest) []domain.FieldIssue {
	var issues []domain.FieldIssue
	if request.Text != nil && utf8.RuneCountInString(*request.Text) > domain.BankCheckMaxTextRunes {
		issues = append(issues, domain.FieldIssue{Path: fieldCheckText, Code: domain.FieldTooLong})
	}
	if request.OptionIDs != nil && len(*request.OptionIDs) > domain.BankCheckMaxOptionCount {
		issues = append(issues, domain.FieldIssue{Path: fieldCheckOptions, Code: domain.FieldTooMany})
	}
	return issues
}

func answerIssues(block domain.TemplateBlock, request CheckRequest) []domain.FieldIssue {
	if block.Type.Structured() {
		if request.Parts == nil || request.Text != nil || request.OptionIDs != nil || !block.ValidParts(*request.Parts) {
			return []domain.FieldIssue{{Path: "body.parts", Code: domain.FieldInvalid}}
		}
		return nil
	}
	if request.Parts != nil {
		return []domain.FieldIssue{{Path: "body.parts", Code: domain.FieldNotAllowed}}
	}
	choice := block.Type == domain.BlockSingleChoice || block.Type == domain.BlockMultipleChoice
	required, forbidden := fieldCheckText, fieldCheckOptions
	present, extra := request.Text != nil, request.OptionIDs != nil
	if choice {
		required, forbidden = fieldCheckOptions, fieldCheckText
		present, extra = request.OptionIDs != nil, request.Text != nil
	}
	var issues []domain.FieldIssue
	if !present {
		issues = append(issues, domain.FieldIssue{Path: required, Code: domain.FieldRequired})
	}
	if extra {
		issues = append(issues, domain.FieldIssue{Path: forbidden, Code: domain.FieldNotAllowed})
	}
	return issues
}

func blockOf(blocks []domain.TemplateBlock, id string) (domain.TemplateBlock, bool) {
	for _, block := range blocks {
		if block.ID == id {
			return block, true
		}
	}
	return domain.TemplateBlock{}, false
}

func (s *Service) Check(ctx context.Context, viewer domain.UserID, id domain.SharedTaskID, request CheckRequest) (CheckResult, error) {
	if issues := checkShape(request); len(issues) > 0 {
		return CheckResult{}, validationOf(issues)
	}
	now, err := s.deps.Clock.Instant(ctx)
	if err != nil {
		return CheckResult{}, err
	}
	release, retryAfter, allowed := s.checks.take(viewer, now)
	if !allowed {
		return CheckResult{}, s.rateLimited(ctx, viewer, domain.BankLimitChecks, retryAfter)
	}
	var result CheckResult
	err = s.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		row, err := listedSharedTask(ctx, repos, id)
		if err != nil {
			return err
		}
		stored, err := storedBlocks(row.blocks)
		if err != nil {
			return err
		}
		block, found := blockOf(stored, request.Block)
		if !found {
			return library.ErrNotFound
		}
		if !block.Type.Automatic() {
			return validationOf([]domain.FieldIssue{{Path: fieldCheckBlock, Code: domain.FieldInvalid}})
		}
		if issues := answerIssues(block, request); len(issues) > 0 {
			return validationOf(issues)
		}
		score, err := domain.ScoreAnswerV1(domain.IssueBlock{TemplateBlock: block}, domain.AnswerValue{Parts: request.Parts, OptionIDs: request.OptionIDs, Text: request.Text})
		if err != nil {
			return fmt.Errorf("%w: %w", errSharedKeyUnscorable, err)
		}
		result = CheckResult{Block: block.ID, Outcome: domain.BankCheckIncorrect}
		if score.Correct {
			result.Outcome = domain.BankCheckCorrect
		}
		return nil
	})
	if err != nil {
		var invalid *library.ValidationError
		if errors.Is(err, library.ErrNotFound) || errors.As(err, &invalid) {
			release()
		}
		return CheckResult{}, err
	}
	s.deps.Logger.LogAttrs(ctx, slog.LevelDebug, "bank.checked", tutorAttribute(viewer), sharedTaskAttribute(id),
		slog.String("outcome", string(result.Outcome)))
	return result, nil
}

func (s *Service) Solution(ctx context.Context, viewer domain.UserID, id domain.SharedTaskID) (Solution, error) {
	now, err := s.deps.Clock.Instant(ctx)
	if err != nil {
		return Solution{}, err
	}
	release, retryAfter, allowed := s.solutions.take(viewer, now)
	if !allowed {
		return Solution{}, s.rateLimited(ctx, viewer, domain.BankLimitSolutions, retryAfter)
	}
	var solution Solution
	err = s.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		row, err := listedSharedTask(ctx, repos, id)
		if err != nil {
			return err
		}
		stored, err := storedBlocks(row.blocks)
		if err != nil {
			return err
		}
		solution = Solution{Blocks: make([]SolutionBlock, 0, len(stored))}
		for _, block := range stored {
			solution.Blocks = append(solution.Blocks, solutionOf(block))
		}
		return nil
	})
	if err != nil {
		if errors.Is(err, library.ErrNotFound) {
			release()
		}
		return Solution{}, err
	}
	s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "bank.solution_read", tutorAttribute(viewer), sharedTaskAttribute(id))
	return solution, nil
}

func solutionOf(block domain.TemplateBlock) SolutionBlock {
	solution := SolutionBlock{
		ID: block.ID, Structure: block.Structure, AcceptedAnswers: block.AcceptedAnswers, Value: block.Value, Tolerance: block.Tolerance, Scoring: block.Scoring,
		Explanation: block.Explanation,
	}
	if block.Options != nil && (block.Type == domain.BlockSingleChoice || block.Type == domain.BlockMultipleChoice) {
		solution.Options = make([]SolutionOption, 0, len(*block.Options))
		for _, option := range *block.Options {
			solution.Options = append(solution.Options, SolutionOption{ID: option.ID, Correct: option.Correct != nil && *option.Correct})
		}
	}
	return solution
}
