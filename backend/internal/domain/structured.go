package domain

import (
	"slices"
	"strings"
)

type StructuredQuestion struct {
	Labels  []string `json:"labels" nullable:"false"`
	Keys    []string `json:"keys" nullable:"false"`
	Columns int32    `json:"columns"`
	Holes   []int32  `json:"holes" nullable:"false"`
	Scale   []int32  `json:"scale" nullable:"false"`
}

type StructuredView struct {
	Labels  []string `json:"labels" nullable:"false"`
	Choices []string `json:"choices" nullable:"false"`
	Columns int32    `json:"columns"`
	Holes   []int32  `json:"holes" nullable:"false"`
}

func (t BlockType) Structured() bool {
	return t == BlockMatching || t == BlockOrdering || t == BlockCloze || t == BlockTable
}

func (b TemplateBlock) StructuredView() *StructuredView {
	q := b.Structure
	if q == nil {
		return nil
	}
	v := &StructuredView{Labels: q.Labels, Columns: q.Columns, Holes: q.Holes, Choices: []string{}}
	if b.Type == BlockMatching || b.Type == BlockOrdering {
		v.Choices = slices.Clone(q.Keys)
		slices.Sort(v.Choices)
	}
	return v
}

func (b TemplateBlock) validStructure() bool {
	q := b.Structure
	if q == nil || b.Points == nil || q.Labels == nil || len(q.Labels) > StructuredMaxParts || q.Holes == nil || !ValidErrorScale(*b.Points, len(q.Keys), q.Scale) {
		return false
	}
	n := len(q.Keys)
	for _, x := range q.Keys {
		if !validPartText(x) || strings.ContainsRune(x, 0) {
			return false
		}
	}
	for _, x := range q.Labels {
		if !validPartText(x) || strings.ContainsRune(x, 0) {
			return false
		}
	}
	if b.Type != BlockTable && (q.Columns != 0 || len(q.Holes) != 0) {
		return false
	}
	if b.Type == BlockMatching {
		return n >= 2 && n <= 10 && len(q.Labels) == n
	}
	if b.Type == BlockOrdering {
		return n >= 2 && n <= 12 && len(q.Labels) == 0
	}
	if b.Type == BlockCloze {
		return n <= 12 && len(q.Labels) == n+1
	}
	cols := int(q.Columns)
	if b.Type != BlockTable || cols < 2 || cols > 6 || len(q.Labels)%cols != 0 || len(q.Labels)/cols < 2 || len(q.Labels)/cols > 10 || len(q.Holes) != n {
		return false
	}
	for i, index := range q.Holes {
		if index < 0 || int(index) >= len(q.Labels) || q.Labels[index] != "" || (i > 0 && index <= q.Holes[i-1]) {
			return false
		}
	}
	return true
}

func structuredProblems(b TemplateBlock) []ProblemCode {
	if !b.validStructure() {
		return []ProblemCode{ProblemStructure}
	}
	q := b.Structure
	seen := map[NormalisedText]bool{}
	for _, x := range q.Keys {
		k := NormaliseTextV1(x)
		if k == "" || ((b.Type == BlockMatching || b.Type == BlockOrdering) && seen[k]) {
			return []ProblemCode{ProblemStructure}
		}
		seen[k] = true
	}
	seen = map[NormalisedText]bool{}
	for i, x := range q.Labels {
		if b.Type == BlockCloze || slices.ContainsFunc(q.Holes, func(h int32) bool { return int(h) == i }) {
			continue
		}
		k := NormaliseTextV1(x)
		if k == "" || (b.Type == BlockMatching && seen[k]) {
			return []ProblemCode{ProblemStructure}
		}
		seen[k] = true
	}
	return nil
}

func (b TemplateBlock) ValidParts(parts []string) bool {
	if !b.validStructure() || len(parts) != len(b.Structure.Keys) {
		return false
	}
	for i, x := range parts {
		if !validPartText(x) || strings.ContainsRune(x, 0) {
			return false
		}
		if x != "" && (b.Type == BlockOrdering || b.Type == BlockMatching) {
			if !slices.Contains(b.Structure.Keys, x) || slices.Contains(parts[:i], x) {
				return false
			}
		}
	}
	return true
}
