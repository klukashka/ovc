package domain_test

import (
	"slices"
	"testing"

	"ovc/backend/internal/domain"
)

func tableFixture() domain.TemplateBlock {
	points := int32(2)
	prompt := "Solve"
	b := domain.TemplateBlock{ID: "12345678-1234-4123-8123-123456789012", Type: domain.BlockTable, Points: &points, Prompt: &prompt}
	q := domain.StructuredQuestion{Columns: 2, Labels: []string{"A", "B", "", ""}, Keys: []string{"secret", "private"}, Holes: []int32{2, 3}, Scale: []int32{2, 1, 0}}
	b.Structure = &q
	return b
}

func TestStructuredShapeAndStudentProjection(t *testing.T) {
	t.Parallel()
	b := tableFixture()

	_, bad := domain.CheckTemplateBlocks([]domain.TemplateBlock{b})
	v := b.StructuredView()

	if len(bad) != 0 {
		t.Fatal(bad)
	}
	if len(v.Choices) != 0 || !slices.Equal(v.Labels, []string{"A", "B", "", ""}) {
		t.Fatal("table disclosed keys")
	}
}

func TestInvalidTableHoles(t *testing.T) {
	t.Parallel()
	b := tableFixture()
	q := b.Structure
	for _, holes := range [][]int32{{2, 2}, {3, 2}, {0, 2}, {-1, 3}, {2, 4}, {2}} {
		q.Holes = holes

		_, bad := domain.CheckTemplateBlocks([]domain.TemplateBlock{b})

		if len(bad) == 0 {
			t.Errorf("accepted holes %v", holes)
		}
	}
}

func matchingFixture() domain.TemplateBlock {
	b := tableFixture()
	q := b.Structure
	b.Type = domain.BlockMatching
	q.Columns = 0
	q.Holes = []int32{}
	q.Labels = []string{"One", "Two"}
	return b
}

func TestMatchingChoiceOrder(t *testing.T) {
	t.Parallel()
	b := matchingFixture()

	v := b.StructuredView()

	if !slices.Equal(v.Choices, []string{"private", "secret"}) || b.Structure.Keys[0] != "secret" {
		t.Fatal("projection order")
	}
}

func TestAmbiguousMatchingPair(t *testing.T) {
	t.Parallel()
	b := matchingFixture()
	b.Structure.Labels[1] = " ONE "

	problems := domain.TemplateProblems([]domain.TemplateBlock{b})

	if len(problems) == 0 {
		t.Fatal("accepted ambiguous pair")
	}
}
