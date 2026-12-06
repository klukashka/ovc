package bank

import (
	"context"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/library"
)

type StructureLine struct {
	Part      int32
	Line      int32
	Topics    []Node
	Count     int32
	Available int32
}

type ExamStructure struct {
	Lines []StructureLine
}

func (s *Service) ExamStructure(ctx context.Context, viewer domain.UserID, exam domain.BankNodeID, subject domain.BankNodeID) (ExamStructure, error) {
	var structure ExamStructure
	err := s.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		nodes, err := repos.Bank.NodesByID(ctx, []domain.BankNodeID{exam, subject})
		if err != nil {
			return err
		}
		lookup := lookupOf(nodes)
		if lookup[exam].Kind != domain.BankNodeExam || lookup[subject].Kind != domain.BankNodeSubject {
			return library.ErrNotFound
		}
		lines, err := repos.Bank.ExamStructureLines(ctx, viewer, exam, subject)
		if err != nil {
			return err
		}
		if len(lines) == 0 {
			return library.ErrNotFound
		}
		language, err := languageOf(ctx, repos, viewer)
		if err != nil {
			return err
		}
		names, err := topicNames(ctx, repos, lines, language)
		if err != nil {
			return err
		}
		structure.Lines = make([]StructureLine, 0, len(lines))
		for _, line := range lines {
			topics := make([]Node, 0, len(line.Topics))
			for _, topic := range line.Topics {
				name, found := names[topic]
				if !found {
					return errStoredNodeGone
				}
				topics = append(topics, Node{ID: topic, Name: name})
			}
			structure.Lines = append(structure.Lines, StructureLine{
				Part: line.Part, Line: line.Line, Topics: topics, Count: line.Count, Available: line.Available,
			})
		}
		return nil
	})
	return structure, err
}

func topicNames(
	ctx context.Context, repos repositories.Repositories, lines []repositories.BankExamStructureLine, language domain.Language,
) (map[domain.BankNodeID]string, error) {
	var ids []domain.BankNodeID
	for _, line := range lines {
		ids = append(ids, line.Topics...)
	}
	rows, err := repos.Bank.NodesByID(ctx, ids)
	if err != nil {
		return nil, err
	}
	names := make(map[domain.BankNodeID]string, len(rows))
	for _, row := range rows {
		names[row.ID] = nameIn(row, language)
	}
	return names, nil
}
