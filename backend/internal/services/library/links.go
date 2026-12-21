package library

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

type LinkedSave struct {
	Tutor    domain.UserID
	Item     repositories.BankLinkItem
	Previous []domain.TemplateBlock
	Saved    []domain.TemplateBlock
	From     []domain.BankLinkFrom
	Now      time.Time
}

type SourceLinks interface {
	ReconcileLinks(ctx context.Context, repos repositories.Repositories, save LinkedSave) error
	DuplicateLinks(ctx context.Context, repos repositories.Repositories, source repositories.BankLinkItem, target repositories.BankLinkItem, now time.Time) error
	RefuseHeldTakedowns(ctx context.Context, repos repositories.Repositories, item repositories.BankLinkItem) error
	RemoveLinks(ctx context.Context, repos repositories.Repositories, item repositories.BankLinkItem, now time.Time) error
	LinkSources(ctx context.Context, repos repositories.Repositories, item repositories.BankLinkItem) (map[string]repositories.BankLinkSource, error)
}

func TemplateLinkItem(template domain.TemplateID) repositories.BankLinkItem {
	return repositories.BankLinkItem{Kind: domain.BankLinkTemplate, ID: domain.EntityID(template)}
}

func AnnotateLinks(blocks []TemplateBlock, sources map[string]repositories.BankLinkSource) []TemplateBlock {
	for index := range blocks {
		if source, linked := sources[blocks[index].ID]; linked {
			blocks[index].Linked = true
			blocks[index].SourceName = &source.SourceName
			blocks[index].SourceTopicID = source.SourceTopicID
		}
	}
	return blocks
}

func StoredBlocks(stored []byte) ([]domain.TemplateBlock, error) {
	var blocks []domain.TemplateBlock
	if err := json.Unmarshal(stored, &blocks); err != nil {
		return nil, fmt.Errorf("decode stored blocks: %w", err)
	}
	return blocks, nil
}

func (s *Service) previousBlocks(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, id domain.TemplateID, from []domain.BankLinkFrom,
) ([]domain.TemplateBlock, error) {
	if len(from) == 0 {
		return nil, nil
	}
	row, err := repos.Library.LiveTemplate(ctx, tutor, id)
	if err != nil {
		return nil, err
	}
	return StoredBlocks(row.Blocks)
}

func (s *Service) linkSources(ctx context.Context, repos repositories.Repositories, id domain.TemplateID) (map[string]repositories.BankLinkSource, error) {
	return s.deps.Links.LinkSources(ctx, repos, TemplateLinkItem(id))
}

func RefuseLinkFrom(blocks []domain.TemplateBlock, from []domain.BankLinkFrom) error {
	if len(from) == 0 {
		return nil
	}
	problems := make([]FieldProblem, 0, len(from))
	for _, link := range from {
		problems = append(problems, FieldProblem{Path: LinkFromPath(blocks, link.Block), Code: domain.FieldInvalid})
	}
	return &ValidationError{Fields: problems}
}

func LinkFromPath(blocks []domain.TemplateBlock, block string) string {
	wanted, valid := domain.ParseUUID[domain.EntityID](block)
	for index, candidate := range blocks {
		parsed, parsedValid := domain.ParseUUID[domain.EntityID](candidate.ID)
		if valid && parsedValid && parsed == wanted {
			return fmt.Sprintf("body.blocks[%d].link_from", index)
		}
	}
	return "body.blocks"
}

func (s *Service) TemplateRead(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, id domain.TemplateID, now time.Time) (Template, error) {
	return s.templateOf(ctx, repos, tutor, id, now)
}

func (s *Service) LogTemplateReferencesAdded(ctx context.Context, attachments []domain.AttachmentID) {
	s.logReferencesAdded(ctx, attachments)
}

func (s *Service) RefuseBeyondTemplateBudget(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, template domain.TemplateID, size int64,
) error {
	return s.refuseBeyondBudget(ctx, repos, tutor, &template, size)
}

func (s *Service) RefuseBeyondTemplateCaps(ctx context.Context, repos repositories.Repositories, tutor domain.UserID) error {
	return s.refuseBeyondTemplateCaps(ctx, repos, tutor)
}

func (s *Service) ReplayCreatedTemplate(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, key string) (Template, bool, error) {
	return s.replayCreate(ctx, repos, tutor, key)
}

func (s *Service) LogTemplateCreated(ctx context.Context, tutor domain.UserID, id domain.TemplateID) {
	s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "library.template.created", tutorAttribute(tutor), templateAttribute(id))
}
