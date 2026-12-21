package notifications

import (
	"bytes"
	"context"
	_ "embed"
	"errors"
	"fmt"
	htmltemplate "html/template"
	"net/url"
	"strings"
	texttemplate "text/template"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

//go:embed templates/finance_low_balance.html
var lowBalanceHTML string

//go:embed templates/finance_low_balance.txt
var lowBalanceText string

//go:embed templates/finance_payment_marked.html
var paymentMarkedHTML string

//go:embed templates/finance_payment_marked.txt
var paymentMarkedText string

type financeView struct {
	core.FinanceEmailText
	Language       domain.Language
	Name           string
	ActionURL      string
	UnsubscribeURL string
}

type financeTemplate struct {
	html *htmltemplate.Template
	text *texttemplate.Template
}

type FinanceEmails struct {
	store          *repositories.Store
	tokens         core.UnsubscribeTokens
	publicURL      string
	studentEnabled bool
	balance        financeTemplate
	marked         financeTemplate
}

func parseFinanceTemplate(name, markup, plain string) (financeTemplate, error) {
	html, err := htmltemplate.New(name + ".html").Option("missingkey=error").Parse(layoutHTML + markup)
	if err != nil {
		return financeTemplate{}, fmt.Errorf("parse %s HTML email: %w", name, err)
	}
	text, err := texttemplate.New(name + ".txt").Option("missingkey=error").Parse(plain)
	if err != nil {
		return financeTemplate{}, fmt.Errorf("parse %s text email: %w", name, err)
	}
	return financeTemplate{html: html, text: text}, nil
}

func NewFinanceEmails(store *repositories.Store, tokens core.UnsubscribeTokens, publicURL string, studentEnabled bool) (*FinanceEmails, error) {
	balance, err := parseFinanceTemplate("finance_low_balance", lowBalanceHTML, lowBalanceText)
	if err != nil {
		return nil, err
	}
	marked, err := parseFinanceTemplate("finance_payment_marked", paymentMarkedHTML, paymentMarkedText)
	if err != nil {
		return nil, err
	}
	return &FinanceEmails{
		store: store, tokens: tokens, publicURL: strings.TrimRight(publicURL, "/"),
		studentEnabled: studentEnabled, balance: balance, marked: marked,
	}, nil
}

func (f *FinanceEmails) Builders() map[domain.OutboxKind]Builder {
	return map[domain.OutboxKind]Builder{
		domain.EventLowBalance:    lowBalanceEmail{emails: f},
		domain.EventPaymentMarked: paymentMarkedEmail{emails: f},
	}
}

type lowBalanceEmail struct {
	emails *FinanceEmails
}

func (b lowBalanceEmail) Build(ctx context.Context, row repositories.ClaimedOutboxRow, now time.Time) (Composition, error) {
	var payload domain.LowBalanceNotice
	if err := decodePayload(row.Payload, &payload); err != nil {
		return Composition{}, err
	}
	card, err := decodeID[domain.RelationshipID](payload.RelationshipID)
	if err != nil {
		return Composition{}, err
	}
	id, err := decodeID[domain.UserID](payload.Recipient)
	if err != nil {
		return Composition{}, err
	}
	repos := b.emails.store.Repositories()
	balance, err := repos.Finance.LowBalanceForEmail(ctx, card, id, b.emails.studentEnabled)
	if errors.Is(err, repositories.ErrNotFound) {
		return Composition{Obsolete: true}, nil
	}
	if err != nil {
		return Composition{}, err
	}
	recipient, found, err := existingUser(ctx, repos, id)
	if err != nil || !found {
		return Composition{Obsolete: !found}, err
	}
	if balance.TutorState != domain.AccountActive {
		return tutorInactive(recipient, domain.EmailGroupLowBalance), nil
	}
	forTutor := id == balance.TutorID
	text, found := core.LowBalanceText(recipient.Language, forTutor)
	if !found {
		return Composition{}, domain.PermanentEffect(fmt.Errorf("%w: no %s text in %s", errUnknownKind, row.Kind, recipient.Language))
	}
	view := financeView{FinanceEmailText: text}
	if forTutor {
		view.Name = text.FormerStudent
		if balance.DisplayName != nil {
			view.Name = *balance.DisplayName
		}
		view.ActionURL = b.emails.publicURL + studentCardsPath + card.String() + "?tab=finance"
	} else {
		view.Name = balance.TutorName
		view.ActionURL = b.emails.publicURL + myTutorsPath + "/" + balance.TutorID.String() + "/payments"
	}
	result, err := b.emails.compose(recipient, domain.EmailGroupLowBalance, b.emails.balance, view, now)
	if err != nil {
		return Composition{}, err
	}
	result.Optional.BalanceCard = &card
	return result, nil
}

type paymentMarkedEmail struct {
	emails *FinanceEmails
}

func (b paymentMarkedEmail) Build(ctx context.Context, row repositories.ClaimedOutboxRow, now time.Time) (Composition, error) {
	var payload domain.PaymentMarkedNotice
	if err := decodePayload(row.Payload, &payload); err != nil {
		return Composition{}, err
	}
	id, err := decodeID[domain.PaymentMarkID](payload.MarkID)
	if err != nil {
		return Composition{}, err
	}
	repos := b.emails.store.Repositories()
	mark, err := repos.Finance.PaymentMarkForEmail(ctx, id)
	if errors.Is(err, repositories.ErrNotFound) {
		return Composition{Obsolete: true}, nil
	}
	if err != nil {
		return Composition{}, err
	}
	recipient, found, err := existingUser(ctx, repos, mark.TutorID)
	if err != nil || !found {
		return Composition{Obsolete: !found}, err
	}
	if recipient.State != domain.AccountActive {
		return tutorInactive(recipient, domain.EmailGroupPaymentMarks), nil
	}
	text, found := core.PaymentMarkedText(recipient.Language)
	if !found {
		return Composition{}, domain.PermanentEffect(fmt.Errorf("%w: no %s text in %s", errUnknownKind, row.Kind, recipient.Language))
	}
	view := financeView{
		FinanceEmailText: text, Name: *mark.DisplayName,
		ActionURL: b.emails.publicURL + studentCardsPath + mark.RelationshipID.String() + "?tab=finance",
	}
	return b.emails.compose(recipient, domain.EmailGroupPaymentMarks, b.emails.marked, view, now)
}

func (f *FinanceEmails) compose(recipient repositories.User, group domain.EmailGroup, tmpl financeTemplate, view financeView, now time.Time) (Composition, error) {
	token, err := f.tokens.Mint(recipient.ID, group, now)
	if err != nil {
		return Composition{}, err
	}
	view.Language = recipient.Language
	view.Name = core.EmailSafeText(view.Name)
	view.UnsubscribeURL = f.publicURL + unsubscribePagePath + "?token=" + url.QueryEscape(token)
	var html, plain bytes.Buffer
	if err := tmpl.html.Execute(&html, view); err != nil {
		return Composition{}, domain.PermanentEffect(fmt.Errorf("render finance HTML email: %w", err))
	}
	if err := tmpl.text.Execute(&plain, view); err != nil {
		return Composition{}, domain.PermanentEffect(fmt.Errorf("render finance text email: %w", err))
	}
	return Composition{
		Recipient: AccountRecipient(recipient.State),
		Optional:  &Optional{Recipient: recipient.ID, Group: group, Capped: true},
		Email: Email{
			To: recipient.Email, Subject: view.Subject, Text: plain.String(), HTML: html.String(),
			Unsubscribe: f.publicURL + unsubscribeAPIPath + "?token=" + url.QueryEscape(token),
		},
	}, nil
}
