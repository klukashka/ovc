package repositories_test

import (
	"fmt"
	"testing"
)

func TestMeetingRecoveryWorkerCancellationProbe(t *testing.T) {
	for round := range 100 {
		t.Run(fmt.Sprintf("round-%03d", round), TestMeetingRecoveryWorkerCancellation)
	}
}
