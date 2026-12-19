package notifications

import (
	"bytes"
	"html/template"
	"strings"
	"testing"

	"ovc/backend/internal/domain"
)

func checkMailView[V accountView | relationshipView | digestView | homeworkView | lessonView](t *testing.T, source, art string, language domain.Language, view V) {
	t.Helper()
	tpl, err := template.New("mail").Option("missingkey=error").Parse(layoutHTML + source)
	if err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer

	err = tpl.Execute(&out, view)

	if err != nil {
		t.Fatal(err)
	}
	body := out.String()
	for _, want := range []string{`lang="` + string(language) + `"`, `src="cid:ovc-logo"`, `src="cid:ovc-` + art + `"`, `href="https://example.org/start"`, "&lt;sentinel&gt;"} {
		if !strings.Contains(body, want) {
			t.Errorf("%s missing %s", art, want)
		}
	}
	if strings.Count(body, "<img ") != 2 || strings.Contains(body, "<sentinel>") || strings.Contains(body, "ZgotmplZ") {
		t.Errorf("invalid %s markup", art)
	}
	if art == "lesson" || art == "homework" || art == "digest" {
		if !strings.Contains(body, `href="https://example.org/stop"`) {
			t.Errorf("missing unsubscribe: %s", art)
		}
	}
}

func TestBrandedEmailViews(t *testing.T) {
	t.Parallel()
	const action = "https://example.org/start"
	const stop = "https://example.org/stop"
	const text = "<sentinel>"

	for _, lang := range []domain.Language{domain.LanguageRussian, domain.LanguageEnglish} {
		checkMailView(t, accountHTML, "account", lang, accountView{Language: lang, Welcome: true, Lines: []string{"Welcome", text}, ActionURL: action})
		checkMailView(t, accountHTML, "security", lang, accountView{Language: lang, Security: true, Lines: []string{text}, ActionURL: action})
		checkMailView(t, relationshipHTML, "relationship", lang, relationshipView{Language: lang, Name: text, ActionURL: action})
		checkMailView(t, lessonHTML, "lesson", lang, lessonView{Language: lang, Title: text, ActionURL: action, UnsubscribeURL: stop})
		checkMailView(t, homeworkHTML, "homework", lang, homeworkView{Language: lang, Title: text, ActionURL: action, UnsubscribeURL: stop})
		checkMailView(t, digestHTML, "digest", lang, digestView{Language: lang, Channels: []digestLine{{Label: text, Count: 1}}, ActionURL: action, UnsubscribeURL: stop})
	}
}
