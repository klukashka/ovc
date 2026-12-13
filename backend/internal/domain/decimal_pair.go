package domain

import (
	"math/big"
	"strings"
)

func parseDecimalPair(parts []string) ([2]*big.Rat, bool) {
	var pair [2]*big.Rat
	if len(parts) != len(pair) {
		return pair, false
	}
	for i, raw := range parts {
		number := strings.TrimSpace(raw)
		if len(number) > AnswerNumberMaxRunes || !numberPatternV1.MatchString(number) {
			return pair, false
		}
		value, err := ParseNumberV1(number)
		if err != nil || i == 1 && value.Sign() < 0 {
			return pair, false
		}
		pair[i] = value
	}
	return pair, true
}

func scoreDecimalPair(block IssueBlock, parts []string) (StoredScore, error) {
	expected, valid := parseDecimalPair(block.Structure.Keys)
	if !valid {
		return StoredScore{}, ErrAnswerKeyInvalid
	}
	if len(parts) != 0 && !block.ValidParts(parts) {
		return StoredScore{}, ErrAnswerShapeInvalid
	}
	actual, numeric := parseDecimalPair(parts)
	if !numeric || actual[0].Cmp(expected[0]) != 0 || actual[1].Cmp(expected[1]) != 0 {
		return StoredScore{}, nil
	}
	return StoredScore{Points: *block.Points, Correct: true}, nil
}
