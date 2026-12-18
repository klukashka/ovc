package main

import (
	"ovc/backend/internal/core"
	"testing"
)

func TestPublicRegistrationRequiresDetailsWithSMTP(t *testing.T) {
	settings := core.Settings{MailBackend: core.MailBackendSMTP}
	if checkPublicRegistration(settings) == nil {
		t.Fatal("accepted unpublished operator")
	}
	settings.TestControl = true
	if err := checkPublicRegistration(settings); err != nil {
		t.Fatal(err)
	}
	settings.TestControl = false
	profile, err := core.NewPublicOperator("Operator", "contact@example.test", "Test Street", "Cloud Street", "Mail Street")
	if err != nil {
		t.Fatal(err)
	}
	settings.PublicOperator = profile
	if err := checkPublicRegistration(settings); err != nil {
		t.Fatal(err)
	}
}
