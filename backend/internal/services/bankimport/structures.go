package bankimport

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

type structureFile struct {
	Lines []structureFileLine `json:"lines"`
}

type structureFileLine struct {
	Part   int32    `json:"part"`
	Line   int32    `json:"line"`
	Count  int32    `json:"count"`
	Topics []string `json:"topics"`
}

type StructureChange struct {
	Lines int
}

func (s *Service) SetStructure(ctx context.Context, exam domain.BankNodeID, subject domain.BankNodeID, path string) (StructureChange, error) {
	document, err := readBounded(path, domain.BankStructureFileMaxBytes)
	if err != nil {
		return StructureChange{}, err
	}
	lines, err := parseStructure(document)
	if err != nil {
		return StructureChange{}, err
	}
	err = s.write(ctx, func(repos repositories.Repositories, now time.Time) error {
		if err := checkStructureNodes(ctx, repos, exam, subject, lines); err != nil {
			return err
		}
		return repos.BankImport.ReplaceStructure(ctx, exam, subject, lines, now)
	})
	return StructureChange{Lines: len(lines)}, err
}

func readBounded(path string, limit int64) (document []byte, err error) {
	directory, name, err := openParent(path)
	if err != nil {
		return nil, err
	}
	defer closeWith(&err, directory)
	file, err := openRegular(directory, name)
	if err != nil {
		return nil, err
	}
	defer closeWith(&err, file)
	document, err = io.ReadAll(io.LimitReader(file, limit+1))
	if err != nil || int64(len(document)) > limit {
		return nil, ErrImportFile
	}
	return document, nil
}

func parseStructure(document []byte) ([]repositories.BankStructureLine, error) {
	decoder := json.NewDecoder(bytes.NewReader(document))
	decoder.DisallowUnknownFields()
	var parsed structureFile
	if err := decoder.Decode(&parsed); err != nil || decoder.More() {
		return nil, ErrInvalidStructure
	}
	if len(parsed.Lines) > domain.BankStructureMaxLines {
		return nil, ErrInvalidStructure
	}
	seen := make(map[int32]bool, len(parsed.Lines))
	lines := make([]repositories.BankStructureLine, 0, len(parsed.Lines))
	for _, line := range parsed.Lines {
		valid := line.Line >= 1 && line.Line <= domain.BankTaskLineMax && line.Part >= 1 && line.Part <= domain.BankTaskPartMax &&
			line.Count >= 1 && line.Count <= domain.BankStructureCountMax && len(line.Topics) >= 1 && !seen[line.Line]
		if !valid {
			return nil, ErrInvalidStructure
		}
		seen[line.Line] = true
		topics, ok := parseTopics(line.Topics)
		if !ok {
			return nil, ErrInvalidStructure
		}
		lines = append(lines, repositories.BankStructureLine{Line: line.Line, Part: line.Part, Count: line.Count, Topics: topics})
	}
	return lines, nil
}

func parseTopics(texts []string) ([]domain.BankNodeID, bool) {
	topics := make([]domain.BankNodeID, 0, len(texts))
	seen := make(map[domain.BankNodeID]bool, len(texts))
	for _, text := range texts {
		topic, valid := domain.ParseUUID[domain.BankNodeID](text)
		if !valid || seen[topic] {
			return nil, false
		}
		seen[topic] = true
		topics = append(topics, topic)
	}
	return topics, true
}

func checkStructureNodes(
	ctx context.Context, repos repositories.Repositories, exam domain.BankNodeID, subject domain.BankNodeID, lines []repositories.BankStructureLine,
) error {
	ids := []domain.BankNodeID{exam, subject}
	for _, line := range lines {
		ids = append(ids, line.Topics...)
	}
	rows, err := repos.BankImport.LockNodes(ctx, ids)
	if err != nil {
		return err
	}
	nodes := make(map[domain.BankNodeID]repositories.BankImportNode, len(rows))
	for _, row := range rows {
		nodes[row.ID] = row
	}
	if !liveNodeOfKind(nodes, exam, domain.BankNodeExam) || !liveNodeOfKind(nodes, subject, domain.BankNodeSubject) {
		return ErrUnknownNode
	}
	sections, err := sectionsOf(ctx, repos, nodes, lines)
	if err != nil {
		return err
	}
	for _, line := range lines {
		for _, topic := range line.Topics {
			if !liveNodeOfKind(nodes, topic, domain.BankNodeTopic) {
				return ErrInvalidStructure
			}
			section, found := sections[*nodes[topic].ParentID]
			examMatches := section.ExamID == nil || *section.ExamID == exam
			if !found || section.ParentID == nil || *section.ParentID != subject || !examMatches {
				return ErrInvalidStructure
			}
		}
	}
	return nil
}

func sectionsOf(
	ctx context.Context, repos repositories.Repositories, nodes map[domain.BankNodeID]repositories.BankImportNode, lines []repositories.BankStructureLine,
) (map[domain.BankNodeID]repositories.BankImportNode, error) {
	var ids []domain.BankNodeID
	for _, line := range lines {
		for _, topic := range line.Topics {
			node, found := nodes[topic]
			if found && node.ParentID != nil {
				ids = append(ids, *node.ParentID)
			}
		}
	}
	rows, err := repos.BankImport.LockNodes(ctx, ids)
	if err != nil {
		return nil, err
	}
	sections := make(map[domain.BankNodeID]repositories.BankImportNode, len(rows))
	for _, row := range rows {
		if row.Kind == domain.BankNodeSection {
			sections[row.ID] = row
		}
	}
	return sections, nil
}

func liveNodeOfKind(nodes map[domain.BankNodeID]repositories.BankImportNode, id domain.BankNodeID, kind domain.BankNodeKind) bool {
	node, found := nodes[id]
	return found && node.Kind == kind && node.RetiredAt == nil
}
