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

func TestDigitPositionScale(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name   string
		answer []string
		want   int32
	}{
		{"repeated digits", []string{"2", "2", "1"}, 2},
		{"one replacement", []string{"2", "3", "1"}, 1},
		{"two replacements", []string{"3", "3", "1"}, 1},
		{"incomplete", []string{"2", "", "1"}, 0},
		{"all wrong", []string{"3", "3", "3"}, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			b := matchingFixture()
			maxDigit := int32(3)
			b.Type = domain.BlockCloze
			b.Structure = &domain.StructuredQuestion{Labels: []string{"A", "B", "C", ""}, Keys: []string{"2", "2", "1"}, Scale: []int32{2, 1, 1, 0}, Holes: []int32{}, DigitMax: &maxDigit, RequireComplete: true}

			score, err := domain.ScoreAnswerV1(domain.IssueBlock{TemplateBlock: b}, domain.AnswerValue{Parts: &tc.answer})

			if err != nil || score.Points != tc.want || score.Correct != (tc.want == 2) {
				t.Fatalf("unexpected score %+v: %v", score, err)
			}
		})
	}
}

func TestDigitPositionConfiguration(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name  string
		limit int32
		key   string
		kind  domain.BlockType
	}{
		{"zero", 0, "1", domain.BlockCloze}, {"large", 10, "1", domain.BlockCloze}, {"wrong kind", 3, "1", domain.BlockMatching}, {"missing limit", -1, "1", domain.BlockCloze}, {"outside", 3, "4", domain.BlockCloze}, {"multiple", 3, "12", domain.BlockCloze},
	} {
		t.Run(tc.name, func(t *testing.T) {
			b := matchingFixture()
			b.Type = tc.kind
			if b.Type == domain.BlockCloze {
				b.Structure.Labels = append(b.Structure.Labels, "")
			}
			b.Structure.Keys = []string{tc.key, "2"}
			b.Structure.RequireComplete = true
			if tc.limit >= 0 {
				b.Structure.DigitMax = &tc.limit
			}

			problems := domain.TemplateProblems([]domain.TemplateBlock{b})

			if len(problems) == 0 {
				t.Fatal("invalid digit configuration accepted")
			}
		})
	}
}

func TestExamPairCredit(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name  string
		parts []string
		want  int32
	}{
		{"both", []string{"239", "259670"}, 2}, {"swapped", []string{"259670", "239"}, 1},
		{"first", []string{"239", "2"}, 1}, {"second", []string{"1", "259670"}, 1},
		{"blank first", []string{"", "259670"}, 1}, {"blank second", []string{"239", ""}, 1},
		{"duplicate", []string{"239", "239"}, 1}, {"wrong place", []string{"259670", ""}, 0},
		{"wrong", []string{"0", "0"}, 0}, {"no answer", nil, 0}, {"padding", []string{" 0239 ", "259670"}, 2},
	} {
		t.Run(tc.name, func(t *testing.T) {
			b := tableFixture()
			b.Structure.PairCredit = true
			b.Structure.Keys = []string{"239", "259670"}

			score, err := domain.ScoreAnswerV1(domain.IssueBlock{TemplateBlock: b}, domain.AnswerValue{Parts: &tc.parts})

			if err != nil || score.Points != tc.want || score.Correct != (tc.want == 2) {
				t.Fatalf("score %+v: %v", score, err)
			}
		})
	}
}

func TestOrdinaryTablesKeepPositionalCredit(t *testing.T) {
	t.Parallel()
	b := tableFixture()
	b.Structure.Keys = []string{"0", "2"}
	parts := []string{"2", "0"}

	score, err := domain.ScoreAnswerV1(domain.IssueBlock{TemplateBlock: b}, domain.AnswerValue{Parts: &parts})

	if err != nil || score.Points != 0 || score.Correct {
		t.Fatal("normal table gained swap credit")
	}
}

func TestPairCreditRejectsIncompatibleScale(t *testing.T) {
	t.Parallel()
	b := tableFixture()
	b.Structure.PairCredit = true
	b.Structure.Scale[1] = 0

	_, bad := domain.CheckTemplateBlocks([]domain.TemplateBlock{b})

	if len(bad) == 0 {
		t.Fatal("accepted incompatible scale")
	}
}
