package domain

import (
	"errors"
	"math/big"
	"regexp"
	"strings"
	"unicode"

	"golang.org/x/text/cases"
	"golang.org/x/text/unicode/norm"
)

type NormalisationVersion int

const NormalisationVersion1 NormalisationVersion = 1

type NormalisedText string

var ErrNumberInvalid = errors.New("the text is not a number under number parsing version 1")

var punctuationReplacementsV1 = strings.NewReplacer(
	"«", `"`, "»", `"`, "„", `"`, "“", `"`, "”", `"`, "‟", `"`,
	"‘", "'", "’", "'", "‚", "'", "‛", "'", "′", "'", "‹", "'", "›", "'",
	"‐", "-", "‑", "-", "‒", "-", "–", "-", "—", "-", "―", "-", "−", "-",
)

var numberPatternV1 = regexp.MustCompile(`^[+-]?[0-9]+([.,][0-9]+)?$`)

func NormaliseTextV1(text string) NormalisedText {
	folded := norm.NFKC.String(foldCaseV1(norm.NFKC.String(text)))
	replaced := punctuationReplacementsV1.Replace(replaceYoV1(folded))
	return NormalisedText(strings.Join(strings.Fields(replaced), " "))
}

func NormaliseNFC(text string) string {
	return norm.NFC.String(text)
}

func foldCaseV1(text string) string {
	return strings.Map(foldCherokeeToUpper, cases.Fold().String(text))
}

func foldCherokeeToUpper(letter rune) rune {
	if unicode.Is(unicode.Cherokee, letter) {
		return unicode.ToUpper(letter)
	}
	return letter
}

func replaceYoV1(text string) string {
	for strings.Contains(text, "ё") {
		text = norm.NFKC.String(strings.ReplaceAll(text, "ё", "е"))
	}
	return text
}

func ParseNumberV1(text string) (*big.Rat, error) {
	compact := strings.ReplaceAll(string(NormaliseTextV1(text)), " ", "")
	if strings.Contains(compact, ",") && strings.Contains(compact, ".") {
		return nil, ErrNumberInvalid
	}
	if !numberPatternV1.MatchString(compact) {
		return nil, ErrNumberInvalid
	}
	value, parsed := new(big.Rat).SetString(strings.Replace(compact, ",", ".", 1))
	if !parsed {
		return nil, ErrNumberInvalid
	}
	return value, nil
}

type ComparisonProfile string

const (
	spanishExam ComparisonProfile = "es_exam_v1"
	frenchExam  ComparisonProfile = "fr_exam_v1"
)

func validComparison(profile ComparisonProfile) bool {
	return profile == spanishExam || profile == frenchExam
}

func examLetter(profile ComparisonProfile, r rune) rune {
	if profile == spanishExam {
		switch r {
		case 'á':
			return 'a'
		case 'é':
			return 'e'
		case 'í':
			return 'i'
		case 'ó':
			return 'o'
		case 'ú', 'ü':
			return 'u'
		case 'ñ':
			return 'n'
		}
	}
	if profile == frenchExam {
		switch r {
		case 'à', 'â', 'ä':
			return 'a'
		case 'ç':
			return 'c'
		case 'é', 'è', 'ê', 'ë':
			return 'e'
		case 'î', 'ï':
			return 'i'
		case 'ô', 'ö':
			return 'o'
		case 'ù', 'û', 'ü':
			return 'u'
		case 'ÿ':
			return 'y'
		}
	}
	return r
}

func comparisonText(profile *ComparisonProfile, value string) NormalisedText {
	if profile == nil {
		return NormaliseTextV1(value)
	}
	return NormalisedText(strings.Map(func(r rune) rune {
		if r >= 'A' && r <= 'Z' || r >= 'À' && r <= 'Þ' || r == 'Ÿ' || r == 'Œ' {
			r = unicode.ToLower(r)
		}
		return examLetter(*profile, r)
	}, NormaliseNFC(value)))
}
