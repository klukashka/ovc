package bank

import (
	"context"
	"errors"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/library"
)

var errStoredNodeGone = errors.New("a stored bank task names a node that is gone")

type Node struct {
	ID   domain.BankNodeID
	Name string
}

type SharedFilter struct {
	Exam domain.BankNodeID
	Part *int32
	Line *int32
}

type TreeNode struct {
	SharedFilters []SharedFilter
	ID            domain.BankNodeID
	Kind          domain.BankNodeKind
	Parent        *domain.BankNodeID
	Exam          *domain.BankNodeID
	Name          string
	Retired       bool
}

func (s *Service) Nodes(ctx context.Context, viewer domain.UserID) ([]TreeNode, error) {
	var tree []TreeNode
	err := s.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		language, err := languageOf(ctx, repos, viewer)
		if err != nil {
			return err
		}
		rows, err := repos.Bank.Nodes(ctx)
		if err != nil {
			return err
		}
		filters, err := repos.Bank.SharedFilters(ctx)
		if err != nil {
			return err
		}
		bySubject := make(map[domain.BankNodeID][]SharedFilter)
		for _, f := range filters {
			if f.ExamID == nil {
				return errStoredNodeGone
			}
			bySubject[f.SubjectID] = append(bySubject[f.SubjectID], SharedFilter{Exam: *f.ExamID, Part: f.Part, Line: f.Line})
		}
		tree = make([]TreeNode, 0, len(rows))
		for _, row := range rows {
			tree = append(tree, TreeNode{SharedFilters: bySubject[row.ID],
				ID: row.ID, Kind: row.Kind, Parent: row.ParentID, Exam: row.ExamID, Name: nameIn(row, language), Retired: row.RetiredAt != nil,
			})
		}
		return nil
	})
	return tree, err
}

func languageOf(ctx context.Context, repos repositories.Repositories, viewer domain.UserID) (domain.Language, error) {
	user, err := repos.Users.ByID(ctx, viewer)
	if err != nil {
		return "", err
	}
	return user.Language, nil
}

func nameIn(row repositories.BankNodeRow, language domain.Language) string {
	return library.BankNodeName(row, language)
}

func lookupOf(rows []repositories.BankNodeRow) domain.BankNodeLookup {
	lookup := make(domain.BankNodeLookup, len(rows))
	for _, row := range rows {
		lookup[row.ID] = domain.BankNode{ID: row.ID, Kind: row.Kind, Parent: row.ParentID, Exam: row.ExamID, Retired: row.RetiredAt != nil, Position: row.Position}
	}
	return lookup
}

func (s *Service) checkPlace(ctx context.Context, repos repositories.Repositories, place domain.BankPlace, kept *domain.BankPlace) error {
	rows, err := repos.Bank.NodesByID(ctx, place.Nodes())
	if err != nil {
		return err
	}
	lookup := lookupOf(rows)
	if !lookup.Known(place, kept) {
		return library.ErrNotFound
	}
	if issues := lookup.Check(place); len(issues) > 0 {
		return validationOf(issues)
	}
	return nil
}

func validationOf(issues []domain.FieldIssue) *library.ValidationError {
	problems := make([]library.FieldProblem, 0, len(issues))
	for _, issue := range issues {
		problems = append(problems, library.FieldProblem{Path: issue.Path, Code: issue.Code})
	}
	return &library.ValidationError{Fields: problems}
}

type placeNames struct {
	subject Node
	section Node
	topic   Node
	exam    *Node
}

type nodeNames map[domain.BankNodeID]Node

func (s *Service) namesOf(ctx context.Context, repos repositories.Repositories, place domain.BankPlace, language domain.Language) (placeNames, error) {
	named, err := loadNodeNames(ctx, repos, []domain.BankPlace{place}, language)
	if err != nil {
		return placeNames{}, err
	}
	return named.forPlace(place)
}

func loadNodeNames(ctx context.Context, repos repositories.Repositories, places []domain.BankPlace, language domain.Language) (nodeNames, error) {
	seen := make(map[domain.BankNodeID]struct{})
	var ids []domain.BankNodeID
	for _, place := range places {
		for _, id := range place.Nodes() {
			if _, found := seen[id]; !found {
				seen[id] = struct{}{}
				ids = append(ids, id)
			}
		}
	}
	rows, err := repos.Bank.NodesByID(ctx, ids)
	if err != nil {
		return nil, err
	}
	named := make(nodeNames, len(rows))
	for _, row := range rows {
		named[row.ID] = Node{ID: row.ID, Name: nameIn(row, language)}
	}
	return named, nil
}

func (named nodeNames) forPlace(place domain.BankPlace) (placeNames, error) {
	names := placeNames{}
	for _, entry := range []struct {
		id     domain.BankNodeID
		target *Node
	}{{place.Subject, &names.subject}, {place.Section, &names.section}, {place.Topic, &names.topic}} {
		node, found := named[entry.id]
		if !found {
			return placeNames{}, errStoredNodeGone
		}
		*entry.target = node
	}
	if place.Exam != nil {
		node, found := named[*place.Exam]
		if !found {
			return placeNames{}, errStoredNodeGone
		}
		names.exam = &node
	}
	return names, nil
}
