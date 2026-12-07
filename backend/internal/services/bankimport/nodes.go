package bankimport

import (
	"context"
	"errors"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

type Node struct {
	ID       domain.BankNodeID
	Kind     domain.BankNodeKind
	Parent   *domain.BankNodeID
	Exam     *domain.BankNodeID
	Slug     string
	NameRu   string
	NameEn   string
	Position int32
	Retired  bool
}

type NewNode struct {
	Kind   domain.BankNodeKind
	Parent *domain.BankNodeID
	Exam   *domain.BankNodeID
	Slug   string
	NameRu string
	NameEn string
}

func nodeOf(row repositories.BankImportNode) Node {
	return Node{
		ID: row.ID, Kind: row.Kind, Parent: row.ParentID, Exam: row.ExamID, Slug: row.Slug, NameRu: row.NameRu, NameEn: row.NameEn,
		Position: row.Position, Retired: row.RetiredAt != nil,
	}
}

func (s *Service) Nodes(ctx context.Context) ([]Node, error) {
	rows, err := s.deps.Store.Repositories().BankImport.Nodes(ctx)
	if err != nil {
		return nil, err
	}
	nodes := make([]Node, 0, len(rows))
	for _, row := range rows {
		nodes = append(nodes, nodeOf(row))
	}
	return nodes, nil
}

func (s *Service) AddNode(ctx context.Context, request NewNode) (domain.BankNodeID, error) {
	if !validNewNode(request) {
		return domain.BankNodeID{}, ErrInvalidNode
	}
	id, err := core.NewID[domain.BankNodeID](s.deps.Random)
	if err != nil {
		return domain.BankNodeID{}, err
	}
	err = s.write(ctx, func(repos repositories.Repositories, now time.Time) error {
		if err := checkNewNodePlace(ctx, repos, request); err != nil {
			return err
		}
		position, err := repos.BankImport.NextNodePosition(ctx, request.Kind, request.Parent)
		if err != nil {
			return err
		}
		err = repos.BankImport.CreateNode(ctx, repositories.NewBankNode{
			ID: id, Kind: request.Kind, Parent: request.Parent, Exam: request.Exam, Slug: request.Slug, NameRu: request.NameRu, NameEn: request.NameEn,
			Position: position, Now: now,
		})
		if errors.Is(err, repositories.ErrBankSlugTaken) {
			return ErrSlugTaken
		}
		return err
	})
	return id, err
}

func validNewNode(request NewNode) bool {
	if !domain.ValidBankSlug(request.Slug) || !domain.ValidBankNodeName(request.NameRu) || !domain.ValidBankNodeName(request.NameEn) {
		return false
	}
	switch request.Kind {
	case domain.BankNodeSubject, domain.BankNodeExam:
		return request.Parent == nil && request.Exam == nil
	case domain.BankNodeSection:
		return request.Parent != nil
	case domain.BankNodeTopic:
		return request.Parent != nil && request.Exam == nil
	}
	return false
}

func checkNewNodePlace(ctx context.Context, repos repositories.Repositories, request NewNode) error {
	var ids []domain.BankNodeID
	if request.Parent != nil {
		ids = append(ids, *request.Parent)
	}
	if request.Exam != nil {
		ids = append(ids, *request.Exam)
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := repos.BankImport.LockNodes(ctx, ids)
	if err != nil {
		return err
	}
	locked := make(map[domain.BankNodeID]repositories.BankImportNode, len(rows))
	for _, row := range rows {
		locked[row.ID] = row
	}
	for _, id := range ids {
		row, found := locked[id]
		if !found {
			return ErrUnknownNode
		}
		if row.RetiredAt != nil {
			return ErrInvalidNode
		}
	}
	wantedParent := domain.BankNodeSubject
	if request.Kind == domain.BankNodeTopic {
		wantedParent = domain.BankNodeSection
	}
	if request.Parent != nil && locked[*request.Parent].Kind != wantedParent {
		return ErrInvalidNode
	}
	if request.Exam != nil && locked[*request.Exam].Kind != domain.BankNodeExam {
		return ErrInvalidNode
	}
	return nil
}

func (s *Service) RenameNode(ctx context.Context, id domain.BankNodeID, nameRu string, nameEn string) error {
	if !domain.ValidBankNodeName(nameRu) || !domain.ValidBankNodeName(nameEn) {
		return ErrInvalidNode
	}
	return s.write(ctx, func(repos repositories.Repositories, now time.Time) error {
		if _, err := lockNode(ctx, repos, id); err != nil {
			return err
		}
		_, err := repos.BankImport.RenameNode(ctx, id, nameRu, nameEn, now)
		return err
	})
}

func (s *Service) RetireNode(ctx context.Context, id domain.BankNodeID) error {
	return s.write(ctx, func(repos repositories.Repositories, now time.Time) error {
		if _, err := lockNode(ctx, repos, id); err != nil {
			return err
		}
		_, err := repos.BankImport.RetireNode(ctx, id, now)
		return err
	})
}

func lockNode(ctx context.Context, repos repositories.Repositories, id domain.BankNodeID) (repositories.BankImportNode, error) {
	row, err := repos.BankImport.LockNode(ctx, id)
	if errors.Is(err, repositories.ErrNotFound) {
		return row, ErrUnknownNode
	}
	return row, err
}
