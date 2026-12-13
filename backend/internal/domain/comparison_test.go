package domain_test

import (
	"testing"

	"ovc/backend/internal/domain"
)

func TestExamComparison(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name, profile, key, answer string
		correct                    bool
	}{
		{"ordinary", "", "mañana", "manana", false},
		{"spanish", "es_exam_v1", "mañana", "MANANA", true},
		{"composed", "es_exam_v1", "reuniéndose", "reunie\u0301ndose", true},
		{"french", "fr_exam_v1", "français", "FRANCAIS", true},
		{"reverse", "fr_exam_v1", "eleve", "Élève", true},
		{"wrong language", "fr_exam_v1", "mañana", "manana", false},
		{"unlisted mark", "es_exam_v1", "màl", "mal", false},
		{"compatibility letter", "es_exam_v1", "sol", "soℓ", false},
		{"fullwidth", "es_exam_v1", "sol", "ｓｏｌ", false},
		{"ligature", "fr_exam_v1", "effet", "eﬀet", false},
		{"punctuation", "fr_exam_v1", "l'eau", "l’eau", false},
		{"capital accented", "es_exam_v1", "manana", "MAÑANA", true},
		{"different letter", "es_exam_v1", "mañana", "manano", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			b := domain.TemplateBlock{Type: domain.BlockShortText, Points: points(1), AcceptedAnswers: &[]string{tc.key}}
			if tc.profile != "" {
				profile := domain.ComparisonProfile(tc.profile)
				b.ComparisonProfile = &profile
			}

			got, err := domain.ScoreAnswerV1(domain.IssueBlock{TemplateBlock: b}, domain.AnswerValue{Text: &tc.answer})

			if err != nil || got.Correct != tc.correct || got.Normalised == nil || *got.Normalised != string(domain.NormaliseTextV1(tc.answer)) {
				t.Fatalf("unexpected comparison %+v, %v", got, err)
			}
		})
	}
}

func TestComparisonPreservesCopyWarning(t *testing.T) {
	t.Parallel()
	b := domain.TemplateBlock{Type: domain.BlockShortText, Points: points(1), AcceptedAnswers: &[]string{"manana"}}
	key, ok := domain.BankCopyKeyOf(b)
	if !ok {
		t.Fatal("missing key")
	}
	fingerprint, err := key.Fingerprint()
	if err != nil {
		t.Fatal(err)
	}
	profile := domain.ComparisonProfile("es_exam_v1")
	b.ComparisonProfile = &profile

	same, firstErr := domain.BankKeyEarnsPoints(b, key, fingerprint)
	b.AcceptedAnswers = &[]string{"mañana"}
	equivalent, secondErr := domain.BankKeyEarnsPoints(b, key, fingerprint)

	if firstErr != nil || secondErr != nil || !same || !equivalent {
		t.Fatal("missing warning for copied answer")
	}
}
