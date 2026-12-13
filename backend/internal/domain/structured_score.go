package domain

import "unicode/utf8"

const StructuredMaxParts = 60

func ValidErrorScale(points int32, parts int, scale []int32) bool {
	if !questionPointsValid(points) || parts < 1 || parts > StructuredMaxParts || len(scale) != parts+1 {
		return false
	}
	if scale[0] != points || scale[parts] != 0 {
		return false
	}
	for i := 1; i <= parts; i++ {
		if scale[i] > scale[i-1] {
			return false
		}
	}
	return true
}

func ScorePartsV1(points int32, scale []int32, expected, given []string) (AutoScore, error) {
	if !ValidErrorScale(points, len(expected), scale) {
		return AutoScore{}, ErrAnswerKeyInvalid
	}
	if len(given) != 0 && len(given) != len(expected) {
		return AutoScore{}, ErrAnswerShapeInvalid
	}
	mistakes := 0
	for i, key := range expected {
		if !validPartText(key) {
			return AutoScore{}, ErrAnswerKeyInvalid
		}
		target := NormaliseTextV1(key)
		if target == "" {
			return AutoScore{}, ErrAnswerKeyInvalid
		}
		if len(given) == 0 {
			mistakes++
			continue
		}
		if !validPartText(given[i]) {
			return AutoScore{}, ErrAnswerShapeInvalid
		}
		if NormaliseTextV1(given[i]) != target {
			mistakes++
		}
	}
	return AutoScore{Points: scale[mistakes], Correct: mistakes == 0}, nil
}

func validPartText(value string) bool {
	return utf8.ValidString(value) && utf8.RuneCountInString(value) <= AnswerShortTextMaxRunes
}
