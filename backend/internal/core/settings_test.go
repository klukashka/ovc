package core_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"os"
	"strings"
	"testing"

	"ovc/backend/internal/core"
)

func lookupFrom(values map[string]string) core.Lookup {
	return func(name string) (string, bool) {
		value, ok := values[name]
		return value, ok
	}
}

func sentinel(name string) string {
	return "sentinel-" + name
}

func validValues() map[string]string {
	databaseURL := url.URL{Scheme: "postgres", User: url.UserPassword("user", "sentinel-password"), Host: "127.0.0.1:5432", Path: "/ovc_dev"}
	values := map[string]string{"OVC_DATABASE_URL": databaseURL.String(), "OVC_PUBLIC_URL": "https://ovc.example"}
	values["OVC_JWT_SECRET"] = sentinel("jwt-signing-material-0123456789")
	values["OVC_STORAGE_ENDPOINT"] = "https://storage.ovc.example"
	values["OVC_PRESENTATION_STORAGE_ENDPOINT"] = "http://127.0.0.1:58333"
	values["OVC_EXPORT_STORAGE_ENDPOINT"] = "http://127.0.0.1:58333"
	values["OVC_STORAGE_REGION"] = "ru-central1"
	values["OVC_STORAGE_BUCKET"] = "ovc-files"
	values["OVC_STORAGE_ACCESS_KEY"] = sentinel("storage-access-key")
	values["OVC_STORAGE_"+"SECRET_KEY"] = sentinel("storage-secret-key")
	values["OVC_FIELD_ENCRYPTION_KEY"] = sentinelFieldKey
	values["OVC_UNSUBSCRIBE_SIGNING_SECRET"] = sentinelUnsubscribeSecret
	values["OVC_OPERATOR_NAME"] = "Test operator"
	values["OVC_OPERATOR_EMAIL"] = "operator@example.test"
	return values
}

func TestLoadAppliesDefaults(t *testing.T) {
	lookup := lookupFrom(validValues())

	api, apiErr := core.Load(lookup, core.ProcessAPI)
	worker, workerErr := core.Load(lookup, core.ProcessWorker)

	if apiErr != nil || workerErr != nil {
		t.Fatalf("unexpected errors: %v, %v", apiErr, workerErr)
	}
	if api.HTTPAddr != "127.0.0.1:8000" || api.DBPoolSize != 20 || worker.DBPoolSize != 10 {
		t.Fatalf("unexpected defaults: %+v / %+v", api, worker)
	}
	if api.LogLevel != slog.LevelInfo || api.LogFormat != core.LogFormatJSON || api.APIDocsEnabled || api.TestControl {
		t.Fatalf("unexpected defaults: %+v", api)
	}
	if api.Clock != core.ClockSystem || api.MeetingProvider != core.MeetingProviderFake || api.MailBackend != core.MailBackendSink {
		t.Fatalf("unexpected defaults: %+v", api)
	}
}

func TestLoadRefusesInvalidValues(t *testing.T) {
	cases := map[string]map[string]string{
		"missing database URL":        {},
		"unknown log level":           {"OVC_DATABASE_URL": "postgres://x@127.0.0.1/a", "OVC_LOG_LEVEL": "loud"},
		"unknown test control flag":   {"OVC_DATABASE_URL": "postgres://x@127.0.0.1/a", "OVC_TEST_CONTROL": "yes"},
		"unknown docs flag":           {"OVC_DATABASE_URL": "postgres://x@127.0.0.1/a", "OVC_API_DOCS_ENABLED": "1"},
		"real meeting provider":       {"OVC_DATABASE_URL": "postgres://x@127.0.0.1/a", "OVC_MEETING_PROVIDER": "bbb"},
		"unknown mail backend":        {"OVC_DATABASE_URL": "postgres://x@127.0.0.1/a", "OVC_MAIL_BACKEND": "pigeon"},
		"pool size out of range":      {"OVC_DATABASE_URL": "postgres://x@127.0.0.1/a", "OVC_DB_POOL_SIZE": "0"},
		"listen address not h:p":      {"OVC_DATABASE_URL": "postgres://x@127.0.0.1/a", "OVC_HTTP_ADDR": "localhost"},
		"unencoded slash in password": {"OVC_DATABASE_URL": "postgres://x:4471/tail@127.0.0.1:1/a_test"},
		"unencoded at in password":    {"OVC_DATABASE_URL": "postgres://x:p@q@127.0.0.1/a"},
		"driver host variable":        {"OVC_DATABASE_URL": "postgres://x@127.0.0.1/a", "PGHOST": "10.0.0.1"},
		"driver password variable":    {"OVC_DATABASE_URL": "postgres://x@127.0.0.1/a", "PGPASSWORD": "anything"},
	}
	for name, values := range cases {
		t.Run(name, func(t *testing.T) {
			values["OVC_PUBLIC_URL"] = "https://ovc.example"
			values["OVC_JWT_SECRET"] = sentinel("jwt-signing-material-0123456789")
			lookup := lookupFrom(values)

			_, err := core.Load(lookup, core.ProcessAPI)

			var settingsError *core.SettingsError
			if !errors.As(err, &settingsError) {
				t.Fatalf("expected a settings error, got %v", err)
			}
		})
	}
}

func TestBetaVideoRejectsUnusedSecret(t *testing.T) {
	for _, process := range []core.Process{core.ProcessAPI, core.ProcessWorker} {
		values := validValues()
		values["OVC_MEETING_PROVIDER"] = "fake"
		values["OVC_BBB_SECRET"] = sentinel(strings.Repeat("x", 40))

		_, err := core.Load(lookupFrom(values), process)

		var problem *core.SettingsError
		if !errors.As(err, &problem) || problem.Variable != "OVC_BBB_SECRET" {
			t.Fatalf("%s: expected unused secret refusal", process)
		}
	}
}

func TestBetaVideoAllowsEmptySecretWithFake(t *testing.T) {
	values := validValues()
	values["OVC_BBB_SECRET"] = ""

	settings, err := core.Load(lookupFrom(values), core.ProcessAPI)

	if err != nil || settings.MeetingProvider != core.MeetingProviderFake || !settings.BBBSecret.IsZero() {
		t.Fatal("empty example rejected")
	}
}

func TestBetaVideoExampleUsesDisabledProvider(t *testing.T) {
	example, err := os.ReadFile("../../.env.example")
	if err != nil {
		t.Fatal(err)
	}
	values := validValues()
	for _, line := range strings.Split(string(example), "\n") {
		name, value, found := strings.Cut(line, "=")
		if found && (strings.HasPrefix(name, "OVC_BBB_") || name == "OVC_MEETING_PROVIDER") {
			if value == "" {
				t.Fatal("empty video setting in example")
			}
			values[name] = value
		}
	}

	settings, err := core.Load(lookupFrom(values), core.ProcessAPI)

	if err != nil || settings.MeetingProvider != core.MeetingProviderFake || !settings.BBBSecret.IsZero() {
		t.Fatal("expected fake without video secret")
	}
}

func TestBetaVideoRejectsDisabledSecret(t *testing.T) {
	values := betaVideoValues()
	values["OVC_BBB_SECRET"] = "off"

	_, err := core.Load(lookupFrom(values), core.ProcessAPI)

	if err == nil {
		t.Fatal("disabled secret accepted")
	}
}

func betaVideoValues() map[string]string {
	values := validValues()
	values["OVC_PUBLIC_URL"] = "https://beta.ovcplatform.ru"
	values["OVC_PRESENTATION_STORAGE_ENDPOINT"] = values["OVC_STORAGE_ENDPOINT"]
	values["OVC_MEETING_PROVIDER"] = "bbb"
	values["OVC_BBB_URL"] = "https://meet.ovcplatform.ru/bigbluebutton/api"
	values["OVC_BBB_SECRET"] = sentinel(strings.Repeat("x", 40))
	values["OVC_BBB_CHECKSUM_ALGORITHM"] = "sha256"
	return values
}

func TestBetaVideoConfiguration(t *testing.T) {
	for _, process := range []core.Process{core.ProcessAPI, core.ProcessWorker} {
		t.Run(string(process), func(t *testing.T) {
			values := betaVideoValues()

			loaded, err := core.Load(lookupFrom(values), process)

			if err != nil || loaded.MeetingProvider != core.MeetingProviderBBB || loaded.BBBSecret.IsZero() {
				t.Fatal("valid beta configuration rejected")
			}
		})
	}
}

func TestBetaVideoRejectsAdmin(t *testing.T) {
	values := betaVideoValues()

	_, err := core.Load(lookupFrom(values), core.ProcessAdmin)

	if err == nil {
		t.Fatal("admin accepted video")
	}
}

func TestBetaVideoRejectsInvalidConfiguration(t *testing.T) {
	invalid := map[string]string{
		"OVC_BBB_SECRET":             "short",
		"OVC_BBB_URL":                "https://other.example",
		"OVC_PUBLIC_URL":             "https://other.example",
		"OVC_TEST_CONTROL":           "1",
		"OVC_BBB_EMBED_ENABLED":      "1",
		"OVC_BBB_CHECKSUM_ALGORITHM": "sha1",
	}
	for _, process := range []core.Process{core.ProcessAPI, core.ProcessWorker} {
		for name, bad := range invalid {
			t.Run(string(process)+"/"+name, func(t *testing.T) {
				values := betaVideoValues()
				values[name] = bad

				_, err := core.Load(lookupFrom(values), process)

				if err == nil || strings.Contains(err.Error(), values["OVC_BBB_SECRET"]) {
					t.Fatal("unsafe acceptance or disclosure")
				}
			})
		}
	}
}

func TestLoadRefusesIncompleteBigBlueButtonConfigurationInEveryProcess(t *testing.T) {
	for name, process := range map[string]core.Process{"api": core.ProcessAPI, "worker": core.ProcessWorker, "admin": core.ProcessAdmin} {
		t.Run(name, func(t *testing.T) {
			lookup := lookupFrom(map[string]string{
				"OVC_DATABASE_URL":     "postgres://x@127.0.0.1/a",
				"OVC_PUBLIC_URL":       "https://ovc.example",
				"OVC_JWT_SECRET":       sentinel("jwt-signing-material-0123456789"),
				"OVC_MEETING_PROVIDER": "bbb",
			})

			_, err := core.Load(lookup, process)

			var settingsError *core.SettingsError
			if !errors.As(err, &settingsError) || !strings.Contains(err.Error(), "OVC_MEETING_PROVIDER") {
				t.Fatalf("expected a refusal naming the provider setting, got %v", err)
			}
		})
	}
}

func TestLoadRefusesUnsafeTestControlCombinations(t *testing.T) {
	cases := map[string]map[string]string{
		"test clock without the flag":      {"OVC_CLOCK": "test"},
		"flag with a non-loopback listen":  {"OVC_TEST_CONTROL": "1", "OVC_HTTP_ADDR": "0.0.0.0:8000"},
		"flag with a host name listen":     {"OVC_TEST_CONTROL": "1", "OVC_HTTP_ADDR": "localhost:8000"},
		"flag with remote storage":         {"OVC_TEST_CONTROL": "1", "OVC_HTTP_ADDR": "127.0.0.1:8000", "OVC_STORAGE_ENDPOINT": "https://storage.ovc.example"},
		"flag with storage by host name":   {"OVC_TEST_CONTROL": "1", "OVC_HTTP_ADDR": "127.0.0.1:8000", "OVC_STORAGE_ENDPOINT": "http://localhost:58333"},
		"flag with storage on any address": {"OVC_TEST_CONTROL": "1", "OVC_HTTP_ADDR": "127.0.0.1:8000", "OVC_STORAGE_ENDPOINT": "https://0.0.0.0:58333"},
	}
	for name, extra := range cases {
		t.Run(name, func(t *testing.T) {
			values := validValues()
			for key, value := range extra {
				values[key] = value
			}

			_, err := core.Load(lookupFrom(values), core.ProcessAPI)

			if err == nil {
				t.Fatal("expected a refusal")
			}
		})
	}
}

func TestLoadRefusesTestControlWithSMTPMail(t *testing.T) {
	values := validValues()
	for key, value := range map[string]string{
		"OVC_TEST_CONTROL": "1", "OVC_HTTP_ADDR": "127.0.0.1:8000", "OVC_STORAGE_ENDPOINT": "http://127.0.0.1:58333",
		"OVC_PRESENTATION_STORAGE_ENDPOINT": "http://127.0.0.1:58333",
		"OVC_EXPORT_STORAGE_ENDPOINT":       "http://127.0.0.1:58333",
		"OVC_MAIL_BACKEND":                  "smtp", "OVC_SMTP_HOST": "smtp.example", "OVC_MAIL_FROM": "noreply@ovc.example",
	} {
		values[key] = value
	}

	_, err := core.Load(lookupFrom(values), core.ProcessAPI)

	var settingsError *core.SettingsError
	if !errors.As(err, &settingsError) || !strings.Contains(err.Error(), "OVC_MAIL_BACKEND") {
		t.Fatalf("expected a refusal naming OVC_MAIL_BACKEND, got %v", err)
	}
}

func TestLoadChecksTheFakeRoomOrigin(t *testing.T) {
	cases := map[string]struct {
		flag     string
		origin   string
		accepted bool
	}{
		"without the flag": {"0", "https://127.0.0.1:18900", false},
		"a remote origin":  {"1", "https://room.ovc.example:18900", false},
		"a host name":      {"1", "https://localhost:18900", false},
		"another address":  {"1", "https://127.0.0.2:18900", false},
		"a path":           {"1", "https://127.0.0.1:18900/room", false},
		"an empty query":   {"1", "https://127.0.0.1:18900?", false},
		"an empty anchor":  {"1", "https://127.0.0.1:18900#", false},
		"another scheme":   {"1", "ftp://127.0.0.1:18900", false},
		"no port":          {"1", "https://127.0.0.1", false},
		"an invalid port":  {"1", "https://127.0.0.1:99999", false},
		"port zero":        {"1", "https://127.0.0.1:0", false},
		"an exact origin":  {"1", "https://127.0.0.1:18900", true},
		"an IPv6 origin":   {"1", "http://[::1]:18900", true},
	}
	for name, testCase := range cases {
		for _, process := range []core.Process{core.ProcessAPI, core.ProcessWorker} {
			t.Run(name+" in "+string(process), func(t *testing.T) {
				values := validValues()
				values["OVC_TEST_CONTROL"] = testCase.flag
				values["OVC_HTTP_ADDR"] = "127.0.0.1:8000"
				values["OVC_STORAGE_ENDPOINT"] = "http://127.0.0.1:58333"
				values["OVC_PRESENTATION_STORAGE_ENDPOINT"] = "http://127.0.0.1:58333"
				values["OVC_EXPORT_STORAGE_ENDPOINT"] = "http://127.0.0.1:58333"
				values["OVC_FAKE_ROOM_ORIGIN"] = testCase.origin

				settings, err := core.Load(lookupFrom(values), process)

				if testCase.accepted {
					if err != nil || settings.FakeRoomOrigin != testCase.origin {
						t.Fatalf("expected acceptance, got %q, %v", settings.FakeRoomOrigin, err)
					}
					return
				}
				var settingsError *core.SettingsError
				if !errors.As(err, &settingsError) || settingsError.Variable != "OVC_FAKE_ROOM_ORIGIN" {
					t.Fatalf("expected a refusal naming the origin, got %v", err)
				}
			})
		}
	}
}

func TestLoadAcceptsTestControlOnLoopback(t *testing.T) {
	values := validValues()
	values["OVC_TEST_CONTROL"] = "1"
	values["OVC_CLOCK"] = "test"
	values["OVC_HTTP_ADDR"] = "[::1]:8000"
	values["OVC_STORAGE_ENDPOINT"] = "http://[::1]:58333"
	values["OVC_PRESENTATION_STORAGE_ENDPOINT"] = "http://[::1]:58333"
	values["OVC_EXPORT_STORAGE_ENDPOINT"] = "http://[::1]:58333"

	settings, err := core.Load(lookupFrom(values), core.ProcessAPI)

	if err != nil || !settings.TestControl || settings.Clock != core.ClockTest {
		t.Fatalf("expected acceptance, got %+v, %v", settings, err)
	}
}

func bankTestControlValues() map[string]string {
	values := validValues()
	values["OVC_TEST_CONTROL"] = "1"
	values["OVC_CLOCK"] = "test"
	values["OVC_STORAGE_ENDPOINT"] = "http://127.0.0.1:58333"
	return values
}

func TestLoadBankStorageMatchesForTheTestAPIWorkerAndAdmin(t *testing.T) {
	cases := map[string]struct {
		value string
		want  int64
	}{
		"default":    {value: "", want: 10 << 30},
		"configured": {value: "1048576", want: 1 << 20},
		"zero":       {value: "0", want: 0},
	}
	for name, testCase := range cases {
		for label, process := range map[string]core.Process{"test API": core.ProcessAPI, "worker": core.ProcessWorker, "admin": core.ProcessAdmin} {
			t.Run(name+"/"+label, func(t *testing.T) {
				values := bankTestControlValues()
				if testCase.value != "" {
					values["OVC_BANK_STORAGE_BYTES"] = testCase.value
				}

				settings, err := core.Load(lookupFrom(values), process)

				if err != nil || settings.BankStorage != testCase.want {
					t.Fatalf("expected bank storage %d, got %d, %v", testCase.want, settings.BankStorage, err)
				}
			})
		}
	}
}

func TestLoadRefusesInvalidBankStorageForTheTestAPIWorkerAndAdmin(t *testing.T) {
	for name, value := range map[string]string{"negative": "-1", "not bytes": "invalid", "overflow": "9223372036854775808"} {
		for label, process := range map[string]core.Process{"test API": core.ProcessAPI, "worker": core.ProcessWorker, "admin": core.ProcessAdmin} {
			t.Run(name+"/"+label, func(t *testing.T) {
				values := bankTestControlValues()
				values["OVC_BANK_STORAGE_BYTES"] = value

				_, err := core.Load(lookupFrom(values), process)

				var settingsError *core.SettingsError
				if !errors.As(err, &settingsError) || settingsError.Variable != "OVC_BANK_STORAGE_BYTES" {
					t.Fatalf("expected a bank storage settings error, got %v", err)
				}
			})
		}
	}
}

func TestLoadNormalAPILeavesBankStorageUnused(t *testing.T) {
	for name, value := range map[string]string{"default": "", "configured": "1048576", "invalid": "invalid"} {
		t.Run(name, func(t *testing.T) {
			values := validValues()
			if value != "" {
				values["OVC_BANK_STORAGE_BYTES"] = value
			}

			settings, err := core.Load(lookupFrom(values), core.ProcessAPI)

			if err != nil || settings.TestControl || settings.BankStorage != 0 {
				t.Fatalf("the normal API loaded bank storage %d or refused the unused setting: %v", settings.BankStorage, err)
			}
		})
	}
}

func TestLoadErrorsNeverContainValues(t *testing.T) {
	values := map[string]string{"OVC_DATABASE_URL": "", "OVC_LOG_LEVEL": "sentinel-value"}

	_, err := core.Load(lookupFrom(values), core.ProcessAPI)

	if err == nil || strings.Contains(err.Error(), "sentinel-value") {
		t.Fatalf("expected an error without the value, got %v", err)
	}
}

func TestSecretIsRedactedEverywhere(t *testing.T) {
	settings, err := core.Load(lookupFrom(validValues()), core.ProcessAPI)
	if err != nil {
		t.Fatal(err)
	}
	var logged bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logged, nil))

	formatted := fmt.Sprintf("%v %+v %#v %s %q", settings, settings, settings, settings.DatabaseURL, settings.DatabaseURL)
	encoded, encodeErr := json.Marshal(settings)
	logger.Info("settings", slog.Any("settings", settings), slog.Any("url", settings.DatabaseURL))

	if encodeErr != nil {
		t.Fatal(encodeErr)
	}
	for name, output := range map[string]string{"fmt": formatted, "json": string(encoded), "slog": logged.String()} {
		if strings.Contains(output, "sentinel-password") {
			t.Fatalf("%s output exposes the secret: %s", name, output)
		}
	}
	if settings.DatabaseURL.Reveal() == "" {
		t.Fatal("the secret value must stay available to Reveal")
	}
}

type settingsHolder struct {
	settings core.Settings
}

func writeFormatted[T any](t *testing.T, out *strings.Builder, format string, value T) {
	t.Helper()
	if _, err := fmt.Fprintf(out, format, value); err != nil {
		t.Fatal(err)
	}
}

func TestSecretInsideAnUnexportedFieldStaysRedacted(t *testing.T) {
	settings, err := core.Load(lookupFrom(validValues()), core.ProcessAPI)
	if err != nil {
		t.Fatal(err)
	}
	holder := settingsHolder{settings: settings}
	var text bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&text, nil))

	var formatted strings.Builder
	for _, verb := range []string{"v", "s", "q", "x", "X", "t", "c", "d", "U", "e", "E", "f", "g", "G", "b", "o", "p"} {
		for _, flag := range []string{"", "+", "#", "-", " ", "0"} {
			writeFormatted(t, &formatted, "%"+flag+verb+" ", holder)
			writeFormatted(t, &formatted, "%"+flag+verb+" ", settings)
		}
	}
	logger.Info("holder", slog.Any("holder", holder))

	for name, output := range map[string]string{"fmt": formatted.String(), "slog text": text.String()} {
		if strings.Contains(output, "sentinel-password") {
			t.Fatalf("%s output exposes the secret: %s", name, output)
		}
	}
}

func TestDatabaseURLRefusalNeverShowsTheValue(t *testing.T) {
	lookup := lookupFrom(map[string]string{"OVC_DATABASE_URL": "postgres://x:4471/sentinel-tail@127.0.0.1:1/a_test"})

	_, err := core.Load(lookup, core.ProcessAPI)

	if err == nil || strings.Contains(err.Error(), "sentinel-tail") {
		t.Fatalf("expected a refusal without the value, got %v", err)
	}
}

func TestEveryVariableIsDocumented(t *testing.T) {
	example, err := os.ReadFile("../../.env.example")
	if err != nil {
		t.Fatal(err)
	}
	bridgeInstructions, err := os.ReadFile("../../../meet/whiteboards/README.md")
	if err != nil {
		t.Fatal(err)
	}
	documented := map[string]bool{}
	for _, line := range strings.Split(string(example), "\n") {
		name, _, found := strings.Cut(line, "=")
		if found {
			documented[strings.TrimSpace(name)] = true
		}
	}

	var missing []string
	for _, name := range core.VariableNames() {
		if strings.HasPrefix(name, "OVC_WHITEBOARD_BRIDGE_") {
			if documented[name] || !strings.Contains(string(bridgeInstructions), "`"+name+"`") {
				t.Errorf("%s must be documented in the BBB setup and omitted from the development example", name)
			}
			continue
		}
		if !documented[name] {
			missing = append(missing, name)
		}
	}

	if len(missing) > 0 {
		t.Fatalf("backend/.env.example lacks %v", missing)
	}
}

func TestPublicURLMustBeAnHTTPSOrigin(t *testing.T) {
	cases := map[string]struct {
		value       string
		testControl string
		accepted    string
	}{
		"https origin":           {value: "https://ovc.example", accepted: "https://ovc.example"},
		"trailing dot":           {value: "https://ovc.example."},
		"trailing slash":         {value: "https://ovc.example/", accepted: "https://ovc.example"},
		"http with test control": {value: "http://127.0.0.1:4173", testControl: "1", accepted: "http://127.0.0.1:4173"},
		"http without the flag":  {value: "http://ovc.example"},
		"path":                   {value: "https://ovc.example/app"},
		"query":                  {value: "https://ovc.example?next=x"},
		"user info":              {value: "https://user@ovc.example"},
		"missing":                {},
		"scheme without host":    {value: "https:ovc.example"},
		"fragment":               {value: "https://ovc.example#top"},
		"empty port":             {value: "https://ovc.example:"},
		"upper case host":        {value: "https://OVC.Example:8443", accepted: "https://ovc.example:8443"},
		"default https port":     {value: "https://ovc.example:443", accepted: "https://ovc.example"},
		"unicode host":           {value: "https://овц.example"},
		"long IPv6 form":         {value: "https://[2001:DB8:0:0::1]", accepted: "https://[2001:db8::1]"},
		"IPv4 inside IPv6":       {value: "https://[::ffff:1.2.3.4]"},
		"hexadecimal IPv4":       {value: "https://0x7f.0.0.1"},
		"numeric last label":     {value: "https://ovc.123"},
		"padded port":            {value: "https://ovc.example:0443"},
		"short IPv4 form":        {value: "http://127.1:4173", testControl: "1"},
		"loopback IPv6":          {value: "http://[::1]:4173", testControl: "1", accepted: "http://[::1]:4173"},
	}
	for name, testCase := range cases {
		t.Run(name, func(t *testing.T) {
			values := validValues()
			delete(values, "OVC_PUBLIC_URL")
			if testCase.value != "" {
				values["OVC_PUBLIC_URL"] = testCase.value
			}
			if testCase.testControl != "" {
				values["OVC_TEST_CONTROL"] = testCase.testControl
				values["OVC_STORAGE_ENDPOINT"] = "http://127.0.0.1:58333"
				values["OVC_PRESENTATION_STORAGE_ENDPOINT"] = "http://127.0.0.1:58333"
				values["OVC_EXPORT_STORAGE_ENDPOINT"] = "http://127.0.0.1:58333"
			}

			settings, err := core.Load(lookupFrom(values), core.ProcessAPI)

			if testCase.accepted == "" && err == nil {
				t.Fatalf("accepted %q", settings.PublicURL)
			}
			if testCase.accepted != "" && (err != nil || settings.PublicURL != testCase.accepted) {
				t.Fatalf("got %q, %v; want %q", settings.PublicURL, err, testCase.accepted)
			}
		})
	}
}

func TestWorkerSMTPSettingsAreCompleteAndSafe(t *testing.T) {
	complete := map[string]string{
		"OVC_MAIL_BACKEND": "smtp", "OVC_SMTP_HOST": "smtp.example", "OVC_SMTP_USERNAME": sentinel("smtp-user"),
		"OVC_MAIL_FROM": "OVC <noreply@ovc.example>",
	}
	complete["OVC_SMTP_PASSWORD"] = sentinel("smtp-password")
	cases := map[string]map[string]string{
		"empty pair":        {"OVC_DKIM_SELECTOR": "", "OVC_DKIM_PRIVATE_KEY_FILE": ""},
		"empty key":         {"OVC_DKIM_PRIVATE_KEY_FILE": ""},
		"selector alone":    {"OVC_DKIM_SELECTOR": "ovc1"},
		"key alone":         {"OVC_DKIM_PRIVATE_KEY_FILE": "/run/key"},
		"bad selector":      {"OVC_DKIM_SELECTOR": "bad;selector", "OVC_DKIM_PRIVATE_KEY_FILE": "/run/key"},
		"relative key":      {"OVC_DKIM_SELECTOR": "ovc1", "OVC_DKIM_PRIVATE_KEY_FILE": "key"},
		"missing host":      {"OVC_SMTP_HOST": ""},
		"host with a port":  {"OVC_SMTP_HOST": "smtp.example:25"},
		"username alone":    {"OVC_SMTP_PASSWORD": ""},
		"two senders":       {"OVC_MAIL_FROM": "a@ovc.example, b@ovc.example"},
		"header injection":  {"OVC_MAIL_FROM": "noreply@ovc.example\r\nBcc: x@y.example"},
		"unknown TLS mode":  {"OVC_SMTP_TLS": "none"},
		"port out of range": {"OVC_SMTP_PORT": "70000"},
	}
	values := validValues()
	for key, value := range complete {
		values[key] = value
	}
	settings, err := core.Load(lookupFrom(values), core.ProcessWorker)
	if err != nil || settings.SMTP.Port != 587 || settings.SMTP.TLS != core.SMTPStartTLS || settings.MailFrom != "noreply@ovc.example" || settings.RequiresTestDatabase() {
		t.Fatalf("complete settings: %+v, %v", settings, err)
	}
	for name, change := range cases {
		t.Run(name, func(t *testing.T) {
			changed := validValues()
			for key, value := range complete {
				changed[key] = value
			}
			for key, value := range change {
				changed[key] = value
			}

			_, refusal := core.Load(lookupFrom(changed), core.ProcessWorker)

			var settingsError *core.SettingsError
			if !errors.As(refusal, &settingsError) || strings.Contains(refusal.Error(), sentinel("smtp-password")) {
				t.Fatalf("expected a settings error without the password, got %v", refusal)
			}
		})
	}
}

func TestWorkerSMTPCredentialsStayOutOfFormattingAndTheStartupRecord(t *testing.T) {
	values := validValues()
	for key, value := range map[string]string{"OVC_MAIL_BACKEND": "smtp", "OVC_SMTP_HOST": "smtp.example", "OVC_SMTP_USERNAME": sentinel("smtp-user"), "OVC_MAIL_FROM": "noreply@ovc.example"} {
		values[key] = value
	}
	values["OVC_SMTP_PASSWORD"] = sentinel("smtp-password")
	settings, err := core.Load(lookupFrom(values), core.ProcessWorker)
	if err != nil {
		t.Fatal(err)
	}
	var record bytes.Buffer

	core.LogStarted(context.Background(), slog.New(slog.NewJSONHandler(&record, nil)), core.ProcessWorker, settings)
	formatted := fmt.Sprintf("%+v %#v %v", settings, settings, settings.SMTP)

	for _, output := range []string{record.String(), formatted} {
		if strings.Contains(output, sentinel("smtp-password")) || strings.Contains(output, sentinel("smtp-user")) {
			t.Fatalf("credentials leaked into %s", output)
		}
	}
}

func TestOnlyProcessesThatWriteTheSinkRequireATestDatabase(t *testing.T) {
	values := validValues()

	api, apiErr := core.Load(lookupFrom(values), core.ProcessAPI)
	worker, workerErr := core.Load(lookupFrom(values), core.ProcessWorker)

	if apiErr != nil || workerErr != nil || api.RequiresTestDatabase() || !worker.RequiresTestDatabase() {
		t.Fatalf("api %v (%v), worker %v (%v)", api.RequiresTestDatabase(), apiErr, worker.RequiresTestDatabase(), workerErr)
	}
}

func TestSessionSettingsAreBoundedAndOnlyTheAPINeedsThem(t *testing.T) {
	cases := map[string]map[string]string{
		"short signing secret":         {"OVC_JWT_SECRET": "too-short"},
		"missing signing secret":       {"OVC_JWT_SECRET": ""},
		"access lifetime too long":     {"OVC_ACCESS_TOKEN_TTL_SECONDS": "3601"},
		"access lifetime too short":    {"OVC_ACCESS_TOKEN_TTL_SECONDS": "59"},
		"refresh lifetime too long":    {"OVC_REFRESH_TOKEN_TTL_SECONDS": "7776001"},
		"every IPv4 address trusted":   {"OVC_TRUSTED_PROXY_CIDRS": "10.0.0.0/8, 0.0.0.0/0"},
		"every IPv6 address trusted":   {"OVC_TRUSTED_PROXY_CIDRS": "::/0"},
		"halves of every IPv4 address": {"OVC_TRUSTED_PROXY_CIDRS": "0.0.0.0/1,128.0.0.0/1"},
		"a short IPv6 range":           {"OVC_TRUSTED_PROXY_CIDRS": "2000::/3"},
		"an IPv4-mapped range":         {"OVC_TRUSTED_PROXY_CIDRS": "::ffff:10.0.0.0/104"},
		"not a range":                  {"OVC_TRUSTED_PROXY_CIDRS": "10.0.0.1"},
		"negative file quota":          {"OVC_DEFAULT_FILE_QUOTA_BYTES": "-1"},
		"recording quota too large":    {"OVC_DEFAULT_RECORDING_QUOTA_BYTES": "1125899906842625"},
		"quota not a number":           {"OVC_DEFAULT_FILE_QUOTA_BYTES": "5GB"},
	}
	worker := validValues()
	delete(worker, "OVC_JWT_SECRET")
	if _, err := core.Load(lookupFrom(worker), core.ProcessWorker); err != nil {
		t.Fatalf("the worker needed the signing secret: %v", err)
	}
	for name, change := range cases {
		t.Run(name, func(t *testing.T) {
			values := validValues()
			for key, value := range change {
				values[key] = value
			}

			_, err := core.Load(lookupFrom(values), core.ProcessAPI)

			var settingsError *core.SettingsError
			if !errors.As(err, &settingsError) {
				t.Fatalf("expected a settings error, got %v", err)
			}
		})
	}
}

func TestPlainHTTPStorageIsAcceptedOnLocalhostInAnyCase(t *testing.T) {
	values := validValues()
	values["OVC_STORAGE_ENDPOINT"] = "http://LocalHost:58333"

	settings, err := core.Load(lookupFrom(values), core.ProcessAPI)

	if err != nil || settings.Storage.Endpoint != "http://LocalHost:58333" {
		t.Fatalf("got %q, %v", settings.Storage.Endpoint, err)
	}
}

func TestTrustedProxyRangesAtTheWidestAllowedPrefixAreAccepted(t *testing.T) {
	values := validValues()
	values["OVC_TRUSTED_PROXY_CIDRS"] = "10.0.0.0/8, 2001:db8::/32"

	settings, err := core.Load(lookupFrom(values), core.ProcessAPI)

	if err != nil || len(settings.TrustedProxies) != 2 {
		t.Fatalf("got %v, %v", settings.TrustedProxies, err)
	}
}

func TestTutorQuotasDefaultToFiveAndFiftyGigabytes(t *testing.T) {
	values := validValues()

	settings, err := core.Load(lookupFrom(values), core.ProcessAPI)

	if err != nil || settings.TutorQuotas != (core.TutorQuotas{FileBytes: 5_000_000_000, RecordingBytes: 50_000_000_000}) {
		t.Fatalf("quotas %+v, %v", settings.TutorQuotas, err)
	}
}

func TestStorageSettingsAreRequiredAndSafe(t *testing.T) {
	cases := map[string]map[string]string{
		"missing endpoint":     {"OVC_STORAGE_ENDPOINT": ""},
		"plain HTTP elsewhere": {"OVC_STORAGE_ENDPOINT": "http://storage.ovc.example"},
		"endpoint with a path": {"OVC_STORAGE_ENDPOINT": "https://storage.ovc.example/bucket"},
		"endpoint with a user": {"OVC_STORAGE_ENDPOINT": "https://key@storage.ovc.example"},
		"in-memory backend":    {"OVC_STORAGE_BACKEND": "memory"},
		"upper-case bucket":    {"OVC_STORAGE_BUCKET": "OVC"},
		"missing region":       {"OVC_STORAGE_REGION": ""},
		"missing access key":   {"OVC_STORAGE_ACCESS_KEY": ""},
		"missing secret key":   {"OVC_STORAGE_SECRET_KEY": ""},
	}
	for name, change := range cases {
		t.Run(name, func(t *testing.T) {
			values := validValues()
			for key, value := range change {
				values[key] = value
			}

			_, apiErr := core.Load(lookupFrom(values), core.ProcessAPI)
			_, workerErr := core.Load(lookupFrom(values), core.ProcessWorker)

			var settingsError *core.SettingsError
			if !errors.As(apiErr, &settingsError) || !errors.As(workerErr, &settingsError) {
				t.Fatalf("expected settings errors, got %v and %v", apiErr, workerErr)
			}
		})
	}
}

func TestStorageOnLoopbackMayUsePlainHTTPAndKeysStayRedacted(t *testing.T) {
	values := validValues()
	values["OVC_STORAGE_ENDPOINT"] = "http://127.0.0.1:58333"

	settings, err := core.Load(lookupFrom(values), core.ProcessAPI)

	if err != nil || settings.Storage.Endpoint != "http://127.0.0.1:58333" || settings.Storage.Backend != core.StorageBackendS3 {
		t.Fatalf("storage %+v, %v", settings.Storage, err)
	}
	if printed := fmt.Sprintf("%v %+v %#v", settings, settings, settings); strings.Contains(printed, "storage-access-key") || strings.Contains(printed, "storage-secret-key") {
		t.Fatal("a storage key was printed")
	}
}

func TestPresentationStorageEndpointRule(t *testing.T) {
	loopbackTestControl := map[string]string{"OVC_TEST_CONTROL": "1", "OVC_HTTP_ADDR": "127.0.0.1:8000", "OVC_STORAGE_ENDPOINT": "http://127.0.0.1:58333"}
	cases := map[string]struct {
		extra    map[string]string
		value    string
		accepted string
	}{
		"https on a loopback address":        {value: "https://127.0.0.1:58333/", accepted: "https://127.0.0.1:58333"},
		"remote https with the fake":         {value: "https://conferencing-storage.ovc.example"},
		"http on a loopback address":         {value: "http://127.0.0.1:58333", accepted: "http://127.0.0.1:58333"},
		"http on localhost":                  {value: "http://localhost:58333", accepted: "http://localhost:58333"},
		"loopback IP under test control":     {extra: loopbackTestControl, value: "http://127.0.0.1:58333", accepted: "http://127.0.0.1:58333"},
		"missing":                            {},
		"http on a remote host":              {value: "http://storage.ovc.example"},
		"http on loopback with another kind": {extra: map[string]string{"OVC_MEETING_PROVIDER": "bigbluebutton"}, value: "http://127.0.0.1:58333"},
		"localhost under test control":       {extra: loopbackTestControl, value: "http://localhost:58333"},
		"remote https under test control":    {extra: loopbackTestControl, value: "https://storage.ovc.example"},
		"a path":                             {value: "https://storage.ovc.example/bucket"},
		"user information":                   {value: "https://key@storage.ovc.example"},
		"a query":                            {value: "https://storage.ovc.example?x=1"},
		"another scheme":                     {value: "ftp://storage.ovc.example"},
	}
	for name, testCase := range cases {
		t.Run(name, func(t *testing.T) {
			values := validValues()
			delete(values, "OVC_PRESENTATION_STORAGE_ENDPOINT")
			for key, value := range testCase.extra {
				values[key] = value
			}
			if testCase.value != "" {
				values["OVC_PRESENTATION_STORAGE_ENDPOINT"] = testCase.value
			}

			settings, err := core.Load(lookupFrom(values), core.ProcessAPI)

			if testCase.accepted != "" {
				if err != nil || settings.Presentation != testCase.accepted {
					t.Fatalf("got %q, %v; want %q", settings.Presentation, err, testCase.accepted)
				}
				return
			}
			if err == nil || !strings.Contains(err.Error(), "OVC_PRESENTATION_STORAGE_ENDPOINT") {
				t.Fatalf("expected a refusal naming the presentation endpoint, got %v", err)
			}
		})
	}
}

func TestOnlyTheAPINeedsThePresentationStorageEndpoint(t *testing.T) {
	values := validValues()
	delete(values, "OVC_PRESENTATION_STORAGE_ENDPOINT")

	_, workerErr := core.Load(lookupFrom(values), core.ProcessWorker)
	_, apiErr := core.Load(lookupFrom(values), core.ProcessAPI)

	if workerErr != nil || apiErr == nil {
		t.Fatalf("worker %v, api %v", workerErr, apiErr)
	}
}

func TestTheAdministrationCommandNeedsOnlyTheDatabaseAndLogging(t *testing.T) {
	databaseURL := url.URL{Scheme: "postgres", User: url.UserPassword("operator", "sentinel-password"), Host: "127.0.0.1:5432", Path: "/ovc"}
	values := map[string]string{"OVC_DATABASE_URL": databaseURL.String()}

	settings, err := core.Load(lookupFrom(values), core.ProcessAdmin)

	if err != nil || settings.Process != core.ProcessAdmin {
		t.Fatalf("the administration settings needed more than the database: %v", err)
	}
}

func TestExportStorageEndpointRule(t *testing.T) {
	loopbackTestControl := map[string]string{"OVC_TEST_CONTROL": "1", "OVC_HTTP_ADDR": "127.0.0.1:8000", "OVC_STORAGE_ENDPOINT": "http://127.0.0.1:58333"}
	cases := map[string]struct {
		extra    map[string]string
		value    string
		accepted string
	}{
		"remote https":                    {value: "https://storage.ovc.example/", accepted: "https://storage.ovc.example"},
		"http on a loopback address":      {value: "http://127.0.0.1:58333", accepted: "http://127.0.0.1:58333"},
		"loopback IP under test control":  {extra: loopbackTestControl, value: "http://127.0.0.1:58333", accepted: "http://127.0.0.1:58333"},
		"missing":                         {},
		"http on a remote host":           {value: "http://storage.ovc.example"},
		"localhost under test control":    {extra: loopbackTestControl, value: "http://localhost:58333"},
		"remote https under test control": {extra: loopbackTestControl, value: "https://storage.ovc.example"},
		"a path":                          {value: "https://storage.ovc.example/bucket"},
		"user information":                {value: "https://key@storage.ovc.example"},
		"a query":                         {value: "https://storage.ovc.example?x=1"},
		"another scheme":                  {value: "ftp://storage.ovc.example"},
	}
	for name, testCase := range cases {
		t.Run(name, func(t *testing.T) {
			values := validValues()
			delete(values, "OVC_EXPORT_STORAGE_ENDPOINT")
			for key, value := range testCase.extra {
				values[key] = value
			}
			if testCase.value != "" {
				values["OVC_EXPORT_STORAGE_ENDPOINT"] = testCase.value
			}

			settings, err := core.Load(lookupFrom(values), core.ProcessAPI)

			if testCase.accepted != "" {
				if err != nil || settings.ExportEndpoint != testCase.accepted {
					t.Fatalf("got %q, %v; want %q", settings.ExportEndpoint, err, testCase.accepted)
				}
				return
			}
			if err == nil || !strings.Contains(err.Error(), "OVC_EXPORT_STORAGE_ENDPOINT") {
				t.Fatalf("expected a refusal naming the export endpoint, got %v", err)
			}
		})
	}
}

func TestOperatorIsRequiredAndSafeForTheWorkerAndTheTestControlAPI(t *testing.T) {
	invalid := map[string]map[string]string{
		"missing name":               {"OVC_OPERATOR_NAME": ""},
		"blank name":                 {"OVC_OPERATOR_NAME": "   "},
		"over-long name":             {"OVC_OPERATOR_NAME": strings.Repeat("я", 201)},
		"name with a line feed":      {"OVC_OPERATOR_NAME": "sentinel-operator\nBcc: x@y.example"},
		"name with a control":        {"OVC_OPERATOR_NAME": "sentinel-operator\u0007"},
		"name with a direction mark": {"OVC_OPERATOR_NAME": "sentinel-operator\u202e"},
		"name with a zero-width":     {"OVC_OPERATOR_NAME": "sentinel\u200boperator"},
		"name with a line separator": {"OVC_OPERATOR_NAME": "sentinel\u2028operator"},
		"name of invalid UTF-8":      {"OVC_OPERATOR_NAME": "sentinel-operator\xff"},
		"missing email":              {"OVC_OPERATOR_EMAIL": ""},
		"two emails":                 {"OVC_OPERATOR_EMAIL": "sentinel-operator@example.test, b@example.test"},
		"email with a display name":  {"OVC_OPERATOR_EMAIL": "Operator <sentinel-operator@example.test>"},
		"email with a comment":       {"OVC_OPERATOR_EMAIL": "sentinel-operator@example.test (operator)"},
		"email with CR LF":           {"OVC_OPERATOR_EMAIL": "sentinel-operator@example.test\r\nBcc: x@y.example"},
		"over-long email":            {"OVC_OPERATOR_EMAIL": "sentinel-operator@" + strings.Repeat("a", 240) + ".test"},
	}
	testControl := map[string]string{
		"OVC_TEST_CONTROL": "1", "OVC_HTTP_ADDR": "127.0.0.1:8000", "OVC_STORAGE_ENDPOINT": "http://127.0.0.1:58333",
		"OVC_PRESENTATION_STORAGE_ENDPOINT": "http://127.0.0.1:58333", "OVC_EXPORT_STORAGE_ENDPOINT": "http://127.0.0.1:58333",
	}
	for name, change := range invalid {
		t.Run(name, func(t *testing.T) {
			values := validValues()
			for key, value := range change {
				values[key] = value
			}
			controlled := validValues()
			for key, value := range testControl {
				controlled[key] = value
			}
			for key, value := range change {
				controlled[key] = value
			}

			_, workerErr := core.Load(lookupFrom(values), core.ProcessWorker)
			_, controlledErr := core.Load(lookupFrom(controlled), core.ProcessAPI)

			for _, refusal := range []error{workerErr, controlledErr} {
				var settingsError *core.SettingsError
				if !errors.As(refusal, &settingsError) || !strings.Contains(refusal.Error(), "OVC_OPERATOR_") || strings.Contains(refusal.Error(), "sentinel") {
					t.Fatalf("expected a settings error naming the variable without its value, got %v", refusal)
				}
			}
		})
	}
}

func TestOperatorIsTrimmedAndOnlyTheWorkerAndTheTestControlAPINeedIt(t *testing.T) {
	values := validValues()
	values["OVC_OPERATOR_NAME"] = "  Иван Петров " + strings.Repeat("я", 187) + "  "
	values["OVC_OPERATOR_EMAIL"] = " operator@example.test "
	missing := validValues()
	delete(missing, "OVC_OPERATOR_NAME")
	delete(missing, "OVC_OPERATOR_EMAIL")
	adminControlled := map[string]string{"OVC_DATABASE_URL": missing["OVC_DATABASE_URL"], "OVC_TEST_CONTROL": "1"}

	worker, workerErr := core.Load(lookupFrom(values), core.ProcessWorker)
	_, apiErr := core.Load(lookupFrom(missing), core.ProcessAPI)
	_, adminErr := core.Load(lookupFrom(missing), core.ProcessAdmin)
	_, controlledAdminErr := core.Load(lookupFrom(adminControlled), core.ProcessAdmin)

	if workerErr != nil || worker.Operator.Name() != "Иван Петров "+strings.Repeat("я", 187) || worker.Operator.Email() != "operator@example.test" {
		t.Fatalf("the worker loaded %q %q, %v", worker.Operator.Name(), worker.Operator.Email(), workerErr)
	}
	if apiErr != nil || adminErr != nil || controlledAdminErr != nil {
		t.Fatalf("the API %v, ovc-admin %v and ovc-admin under test control %v needed the operator", apiErr, adminErr, controlledAdminErr)
	}
}

func TestPublicOperatorRequiresExplicitPublicationAndCompleteDetails(t *testing.T) {
	values := validValues()
	values["OVC_OPERATOR_NAME"] = "Synthetic Operator"
	values["OVC_OPERATOR_EMAIL"] = "contact@example.test"
	values["OVC_OPERATOR_ADDRESS"] = "  Test Street  "
	lookup := lookupFrom(values)

	hidden, hiddenErr := core.Load(lookup, core.ProcessAPI)
	values["OVC_PUBLISH_OPERATOR"] = "true"
	values["OVC_CLOUD_PROCESSOR"] = "Cloud Street"
	values["OVC_MAIL_PROCESSOR"] = "Mail Street"
	visible, visibleErr := core.Load(lookup, core.ProcessAPI)

	if hiddenErr != nil || visibleErr != nil {
		t.Fatal(hiddenErr, visibleErr)
	}
	if hidden.PublicOperator != (core.PublicOperator{}) {
		t.Fatal("published without opt-in")
	}
	profile := visible.PublicOperator
	if profile.Contact().Name() != "Synthetic Operator" || profile.Contact().Email() != "contact@example.test" || profile.Address() != "Test Street" {
		t.Fatal("unexpected public profile")
	}
}

func TestInvalidPublicOperatorFailsClosed(t *testing.T) {
	for key, value := range map[string]string{"OVC_CLOUD_PROCESSOR": "", "OVC_MAIL_PROCESSOR": "", "OVC_PUBLISH_OPERATOR": "invalid", "OVC_OPERATOR_NAME": "", "OVC_OPERATOR_EMAIL": "invalid", "OVC_OPERATOR_ADDRESS": "private\nline"} {
		t.Run(key, func(t *testing.T) {
			values := validValues()
			values["OVC_PUBLISH_OPERATOR"] = "true"
			values["OVC_CLOUD_PROCESSOR"] = "Cloud Street"
			values["OVC_MAIL_PROCESSOR"] = "Mail Street"
			values["OVC_OPERATOR_NAME"] = "Synthetic Operator"
			values["OVC_OPERATOR_EMAIL"] = "contact@example.test"
			values["OVC_OPERATOR_ADDRESS"] = "Test Street"
			values[key] = value

			_, err := core.Load(lookupFrom(values), core.ProcessAPI)

			if err == nil || !strings.Contains(err.Error(), key) || strings.Contains(err.Error(), "private") {
				t.Fatal("expected a redacted configuration error")
			}
		})
	}
}

func TestExampleAddressCannotBePublished(t *testing.T) {
	values := validValues()
	values["OVC_PUBLISH_OPERATOR"] = "true"
	values["OVC_CLOUD_PROCESSOR"] = "Cloud Street"
	values["OVC_MAIL_PROCESSOR"] = "Mail Street"
	values["OVC_OPERATOR_ADDRESS"] = "REPLACE_WITH_PUBLIC_ADDRESS"

	_, err := core.Load(lookupFrom(values), core.ProcessAPI)

	if err == nil || !strings.Contains(err.Error(), "OVC_OPERATOR_ADDRESS") {
		t.Fatal("accepted the example address")
	}
}

func TestWorkerRequiresPinnedImageOnlyForEnabledPreviews(t *testing.T) {
	digest := strings.Repeat("ab", 32)
	for _, tc := range []struct {
		name, dir, image string
		valid            bool
	}{
		{"disabled", "off", "", true},
		{"missing", "/preview", "", false},
		{"off", "/preview", "off", false},
		{"tag", "/preview", "ovc-program-renderer:2", false},
		{"short", "/preview", "sha256:" + digest[:12], false},
		{"uppercase", "/preview", "sha256:" + strings.ToUpper(digest), false},
		{"nonhex", "/preview", "sha256:" + strings.Repeat("zz", 32), false},
		{"pinned", "/preview", "sha256:" + digest, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			values := validValues()
			values["OVC_PROGRAM_PREVIEW_DIR"] = tc.dir
			values["OVC_PROGRAM_RENDERER_SOCKET"] = "/engine.sock"
			if tc.image != "" {
				values["OVC_PROGRAM_RENDERER_IMAGE_ID"] = tc.image
			}

			settings, err := core.Load(lookupFrom(values), core.ProcessWorker)

			if tc.valid {
				if err != nil || settings.ProgramRendererImageID != tc.image {
					t.Fatalf("unexpected image configuration: %v", err)
				}
			} else if err == nil || !strings.Contains(err.Error(), "OVC_PROGRAM_RENDERER_IMAGE_ID") {
				t.Fatalf("expected renderer image refusal, got %v", err)
			}
		})
	}
}

func TestWorkerDKIMSettings(t *testing.T) {
	values := validValues()
	values["OVC_MAIL_BACKEND"] = "smtp"
	values["OVC_SMTP_HOST"] = "smtp.example"
	values["OVC_MAIL_FROM"] = "noreply@ovc.example"
	values["OVC_DKIM_SELECTOR"] = "ovc1"
	values["OVC_DKIM_PRIVATE_KEY_FILE"] = "/run/key"

	signed, err := core.Load(lookupFrom(values), core.ProcessWorker)

	if err != nil || signed.SMTP.DKIMSelector != "ovc1" || signed.SMTP.DKIMKeyFile != "/run/key" {
		t.Fatal("worker DKIM settings missing")
	}
}
