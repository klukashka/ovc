package api_test

import (
	"fmt"
	"testing"
)

func TestChatUploadCleanupSurvivesPurgeAndDatabaseTimeoutProbe(t *testing.T) {
	for round := range 100 {
		t.Run(fmt.Sprintf("round-%03d", round), TestChatUploadCleanupSurvivesPurgeAndDatabaseTimeout)
	}
}
