package domain_test

import (
	"errors"
	"slices"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
)

func TestStructuredErrorScale(t *testing.T) {
	scale := []int32{2, 1, 1, 0, 0, 0}
	key := []string{"A", "B", "C", "D", "E"}
	for _, tc := range []struct {
		name   string
		answer []string
		want   domain.AutoScore
	}{
		{"exact", key, full(2)},
		{"one omission", []string{"A", "B", "", "D", "E"}, domain.AutoScore{Points: 1}},
		{"swap costs two positions", []string{"B", "A", "C", "D", "E"}, domain.AutoScore{Points: 1}},
		{"three mistakes", []string{"C", "A", "B", "D", "E"}, domain.AutoScore{}},
		{"blank cells", make([]string, 5), domain.AutoScore{}},
		{"unanswered", nil, domain.AutoScore{}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			input := slices.Clone(tc.answer)

			got, err := domain.ScorePartsV1(2, scale, key, input)

			if err != nil || got != tc.want || !slices.Equal(input, tc.answer) {
				t.Errorf("score %+v, error %v, want %+v with unchanged input", got, err, tc.want)
			}
		})
	}
}

func TestStructuredTextAndCorrectness(t *testing.T) {
	key := []string{"Ёлка", "two words"}
	answer := []string{"  елка ", "TWO   WORDS"}

	exact, err := domain.ScorePartsV1(0, []int32{0, 0, 0}, key, answer)
	partial, partialErr := domain.ScorePartsV1(2, []int32{2, 2, 0}, key, []string{"елка", " "})

	if err != nil || partialErr != nil || exact != full(0) || partial != (domain.AutoScore{Points: 2}) {
		t.Errorf("expected independent correctness and points, got %+v, %v and %+v, %v", exact, err, partial, partialErr)
	}
}

func TestStructuredSwapCostsTwoMistakes(t *testing.T) {
	key := []string{"A", "B"}
	answer := []string{"B", "A"}

	got, err := domain.ScorePartsV1(2, []int32{2, 1, 0}, key, answer)

	if err != nil || got != (domain.AutoScore{}) {
		t.Errorf("swapping two distinct positions scored %+v, %v", got, err)
	}
}

func TestStructuredScoreRefusesInvalidScale(t *testing.T) {
	key := []string{"a", "b"}
	for _, scale := range [][]int32{nil, {2, 0}, {1, 1, 0}, {2, 3, 0}, {2, -1, 0}, {2, 1, 1}, {2, 1, 0, 0}} {
		got, err := domain.ScorePartsV1(2, scale, key, nil)

		if !errors.Is(err, domain.ErrAnswerKeyInvalid) || got != (domain.AutoScore{}) {
			t.Errorf("invalid scale %v produced %+v, %v", scale, got, err)
		}
	}
}

func TestStructuredScoreRefusesInvalidAnswer(t *testing.T) {
	key := []string{"a", "b"}
	tooLong := strings.Repeat("Ж", domain.AnswerShortTextMaxRunes+1)
	for _, invalid := range [][]string{{"a"}, {"a", "b", "c"}, {"a", tooLong}, {"a", "\xff"}} {
		got, err := domain.ScorePartsV1(2, []int32{2, 1, 0}, key, invalid)

		if !errors.Is(err, domain.ErrAnswerShapeInvalid) || got != (domain.AutoScore{}) {
			t.Errorf("invalid response produced %+v, %v", got, err)
		}
	}
}

func TestStructuredScoreRefusesInvalidKey(t *testing.T) {
	tooLong := strings.Repeat("Ж", domain.AnswerShortTextMaxRunes+1)
	for _, invalid := range [][]string{{"a", "   "}, {"a", tooLong}, {"a", "\xff"}} {
		got, err := domain.ScorePartsV1(2, []int32{2, 1, 0}, invalid, nil)

		if !errors.Is(err, domain.ErrAnswerKeyInvalid) || got != (domain.AutoScore{}) {
			t.Errorf("invalid key produced %+v, %v", got, err)
		}
	}
}

func TestStructuredScaleBounds(t *testing.T) {
	limit := domain.StructuredMaxParts
	scale := make([]int32, limit+1)
	scale[0] = domain.TemplateMaxPoints

	accepted := domain.ValidErrorScale(scale[0], limit, scale)
	tooMany := domain.ValidErrorScale(scale[0], limit+1, append(scale, 0))
	empty := domain.ValidErrorScale(0, 0, []int32{0})
	excess := domain.ValidErrorScale(domain.TemplateMaxPoints+1, 1, []int32{domain.TemplateMaxPoints + 1, 0})

	if !accepted || tooMany || empty || excess {
		t.Errorf("scale bounds: accepted=%v tooMany=%v empty=%v excess=%v", accepted, tooMany, empty, excess)
	}
}
