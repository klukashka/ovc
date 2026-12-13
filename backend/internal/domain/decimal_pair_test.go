package domain_test

import (
	"errors"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
)

func measurementFixture() domain.TemplateBlock {
	b := matchingFixture()
	b.Type = domain.BlockCloze
	b.Structure = &domain.StructuredQuestion{
		DecimalPair: true, Labels: []string{"Reading: ", "Uncertainty: ", ""}, Keys: []string{"-12,30", "0.01"},
		Scale: []int32{2, 0, 0}, Holes: []int32{},
	}
	return b
}

func TestDecimalPairScore(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name    string
		answer  []string
		correct bool
	}{
		{"signs separators and trailing zeros", []string{" -12.300 ", "+0,010"}, true},
		{"wrong reading", []string{"12.3", "0.01"}, false},
		{"wrong uncertainty", []string{"-12.3", "0.1"}, false},
		{"negative uncertainty", []string{"-12.3", "-0.01"}, false},
		{"precision", []string{"-12.3000000000000000001", "0.01"}, false},
		{"spaces within", []string{"-1 2.3", "0.01"}, false},
		{"units", []string{"-12.3 m", "0.01"}, false},
		{"exponent", []string{"-12.3", "1e-2"}, false},
		{"fraction", []string{"-12.3", "1/100"}, false},
		{"mixed separators", []string{"-12,3.0", "0.01"}, false},
		{"at limit", []string{"-12.3", "0.01" + strings.Repeat("0", 60)}, true},
		{"too long", []string{"-12.3", "0.01" + strings.Repeat("0", 61)}, false},
		{"missing", []string{"-12.3", ""}, false},
		{"unanswered", []string{}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			b := measurementFixture()
			var want int32
			if tc.correct {
				want = *b.Points
			}

			score, err := domain.ScoreAnswerV1(domain.IssueBlock{TemplateBlock: b}, domain.AnswerValue{Parts: &tc.answer})

			if err != nil || score.Correct != tc.correct || score.Points != want {
				t.Fatalf("score %+v: %v", score, err)
			}
		})
	}
}

func TestDecimalPairKeyValidation(t *testing.T) {
	t.Parallel()
	for _, key := range [][]string{{"1", "-0.01"}, {"NaN", "0"}, {"", "1"}, {"2", "0 1"}, {strings.Repeat("1", 65), "0"}} {
		b := measurementFixture()
		b.Structure.Keys = key

		problems := domain.TemplateProblems([]domain.TemplateBlock{b})
		_, err := domain.ScoreAnswerV1(domain.IssueBlock{TemplateBlock: b}, domain.AnswerValue{})

		if len(problems) == 0 || !errors.Is(err, domain.ErrAnswerKeyInvalid) {
			t.Errorf("accepted malformed key %v: %v", key, err)
		}
	}
}

func TestDecimalPairShape(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name   string
		change func(*domain.TemplateBlock)
	}{
		{"other type", func(b *domain.TemplateBlock) { b.Type = domain.BlockMatching; b.Structure.Labels = []string{"A", "B"} }},
		{"digit", func(b *domain.TemplateBlock) {
			n := int32(2)
			b.Structure.DigitMax = &n
			b.Structure.Keys = []string{"1", "2"}
		}},
		{"strict flag", func(b *domain.TemplateBlock) { b.Structure.RequireComplete = true }},
		{"partial", func(b *domain.TemplateBlock) { b.Structure.Scale[1] = 1 }},
		{"extra key", func(b *domain.TemplateBlock) {
			q := b.Structure
			q.Keys = append(q.Keys, "1")
			q.Labels = append(q.Labels, "")
			q.Scale = append(q.Scale, 0)
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			b := measurementFixture()
			tc.change(&b)

			_, bad := domain.CheckTemplateBlocks([]domain.TemplateBlock{b})

			if len(bad) == 0 {
				t.Fatal("accepted invalid measurement shape")
			}
		})
	}
}

func TestBankEquivalentMeasurementWarning(t *testing.T) {
	t.Parallel()
	b := measurementFixture()
	original, found := domain.BankCopyKeyOf(b)
	if !found {
		t.Fatal("missing measurement key")
	}
	fingerprint, err := original.Fingerprint()
	if err != nil {
		t.Fatal(err)
	}
	b.Structure.Keys = []string{"-12.3", "0,010"}

	warned, err := domain.BankKeyEarnsPoints(b, original, fingerprint)

	if err != nil || !warned {
		t.Fatalf("no warning for an equivalent pair: %v", err)
	}
}
