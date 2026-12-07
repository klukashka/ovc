package domain_test

import (
	"bytes"
	"errors"
	"io"
	"slices"
	"testing"

	"ovc/backend/internal/domain"
)

func drawCandidates(ids ...byte) []domain.BankDrawCandidate {
	candidates := make([]domain.BankDrawCandidate, 0, len(ids))
	for _, id := range ids {
		candidates = append(candidates, domain.BankDrawCandidate{Bank: domain.BankShared, ID: domain.EntityID{id}})
	}
	return candidates
}

func TestABankDrawShuffleRejectsBiasedValuesAndFollowsItsSource(t *testing.T) {
	t.Parallel()
	rejected, second, first := []byte{0xff, 0xff, 0xff, 0xff}, []byte{0, 0, 0, 2}, []byte{0, 0, 0, 0}
	source := bytes.NewReader(slices.Concat(rejected, second, first))

	shuffled, err := domain.ShuffleBankDraw(source, drawCandidates('a', 'b', 'c'))

	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(shuffled, drawCandidates('c', 'a', 'b')) {
		t.Fatalf("the shuffle is %v", shuffled)
	}
	if source.Len() != 0 {
		t.Errorf("the shuffle left %d bytes of its source unread", source.Len())
	}
}

func TestABankDrawShuffleFailsWhenItsSourceRunsOut(t *testing.T) {
	t.Parallel()
	source := bytes.NewReader([]byte{0, 0})

	_, err := domain.ShuffleBankDraw(source, drawCandidates('a', 'b'))

	if !errors.Is(err, io.ErrUnexpectedEOF) {
		t.Fatalf("an exhausted source answered %v", err)
	}
}
