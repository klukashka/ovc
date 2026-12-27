package api

import (
	"context"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"ovc/backend/internal/core"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/accounts"
)

type ExternalProvider interface {
	AuthorizationURL(state, verifier, choice string) (string, error)
	Subject(ctx context.Context, state, verifier, code, device string) (string, error)
}

type externalOptions struct {
	Body struct {
		Yandex bool `json:"yandex"`
		VK     bool `json:"vk"`
	}
}

type externalStart struct {
	ContentType string `header:"Content-Type"`
	Provider    string `path:"provider"`
	Body        struct {
		Next   string `json:"next,omitempty" maxLength:"1024"`
		Choice string `json:"choice,omitempty" enum:"mail_ru,ok_ru"`
	}
}

type externalLocation struct {
	SetCookie []string `header:"Set-Cookie"`
	Cache     string   `header:"Cache-Control"`
	Body      struct {
		URL string `json:"url"`
	}
}

type externalCallback struct {
	Provider string `path:"provider"`
	Code     string `query:"code"`
	State    string `query:"state"`
	Device   string `query:"device_id"`
	Browser  string `cookie:"__Host-ovc_id_browser"`
	Next     string `cookie:"__Host-ovc_id_next"`
}

const externalFinishCookie = "__Host-ovc_external_finish"

type externalFinishInput struct {
	Handoff string `cookie:"__Host-ovc_external_finish"`
	Refresh string `cookie:"__Host-ovc_refresh"`
}

type externalFinishOutput struct {
	SetCookie    []string `header:"Set-Cookie"`
	CacheControl string   `header:"Cache-Control"`
	Body         *schemas.AccessToken
}

type externalRedirect struct {
	SetCookie []string `header:"Set-Cookie"`
	Cache     string   `header:"Cache-Control"`
	Location  string   `header:"Location"`
}

type externalLink struct {
	ContentType string `header:"Content-Type"`
	Ticket      string `cookie:"__Host-ovc_id_ticket"`
	Body        struct {
		ConsentVersion string `json:"consent_version,omitempty" maxLength:"32"`
		Password       string `json:"password" minLength:"1" maxLength:"128"`
	}
}

type externalSignUp struct {
	ContentType string `header:"Content-Type"`
	Ticket      string `cookie:"__Host-ovc_id_ticket"`
	Body        struct {
		Role domain.Role `json:"role" enum:"tutor,student"`

		TermsVersion   string          `json:"terms_version" maxLength:"32"`
		ConsentVersion string          `json:"consent_version" maxLength:"32"`
		Name           string          `json:"name" maxLength:"400"`
		Email          string          `json:"email" maxLength:"254"`
		Language       domain.Language `json:"language" enum:"ru,en"`
		Timezone       string          `json:"timezone"`
		Consent        bool            `json:"consent"`
		TutorCode      *string         `json:"tutor_code,omitempty" maxLength:"64"`
	}
}

func (r *router) registerExternalLogin() {
	register(r, operation("external-options", http.MethodGet, "/api/v1/auth/external"), AudiencePublic, r.externalOptions)
	start := operation("external-start", http.MethodPost, "/api/v1/auth/external/{provider}/start")
	start.Middlewares = append(start.Middlewares, r.requireOrigin, r.recordClientAddress)
	register(r, start, AudiencePublic, r.externalStart)
	callback := operation("external-callback", http.MethodGet, "/api/v1/auth/external/{provider}/callback")
	callback.DefaultStatus = http.StatusSeeOther
	register(r, callback, AudiencePublic, r.externalCallback)

	finish := operation("external-finish", http.MethodPost, "/api/v1/auth/external/finish")
	finish.Middlewares = append(finish.Middlewares, r.requireOrigin)
	finish.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden)
	register(r, finish, AudiencePublic, r.externalFinish)
	link := operation("external-link", http.MethodPost, "/api/v1/auth/external/link")
	link.DefaultStatus = http.StatusNoContent
	link.Middlewares = append(link.Middlewares, r.requireOrigin)
	register(r, link, AudienceUser, r.externalLink)
	signup := operation("external-register", http.MethodPost, "/api/v1/auth/external/register")
	signup.DefaultStatus = http.StatusAccepted
	signup.Middlewares = append(signup.Middlewares, r.requireOrigin, r.recordClientAddress)
	register(r, signup, AudiencePublic, r.externalRegister)
}

func (r *router) externalOptions(context.Context, *struct{}) (*externalOptions, error) {
	out := new(externalOptions)
	out.Body.Yandex = r.auth.IdentityProviders["yandex"] != nil
	out.Body.VK = r.auth.IdentityProviders["vk"] != nil
	return out, nil
}

func externalCookie(name, value string, lifetime time.Duration, mode http.SameSite) string {
	maxAge := int(lifetime / time.Second)
	if mode == http.SameSiteLaxMode {
		return (&http.Cookie{
			Name: name, Value: value, Path: "/", MaxAge: maxAge,
			HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode,
		}).String()
	}
	return (&http.Cookie{
		Name: name, Value: value, Path: "/", MaxAge: maxAge,
		HttpOnly: true, Secure: true, SameSite: http.SameSiteStrictMode,
	}).String()
}

func (r *router) externalStart(ctx context.Context, in *externalStart) (*externalLocation, error) {
	if err := requireJSON(ctx, in.ContentType); err != nil {
		return nil, err
	}
	provider := r.auth.IdentityProviders[in.Provider]
	if provider == nil {
		return nil, NewError(ctx, domain.ErrorNotFound)
	}
	attempt, err := r.auth.Accounts.BeginExternalLogin(ctx, in.Provider, clientAddress(ctx))
	if err != nil {
		return nil, r.loginError(ctx, err)
	}
	location, err := provider.AuthorizationURL(attempt.State, attempt.Verifier, in.Body.Choice)
	if err != nil {
		return nil, NewError(ctx, domain.ErrorBadRequest)
	}
	out := &externalLocation{SetCookie: []string{externalCookie("__Host-ovc_id_browser", attempt.Browser, accounts.ExternalLoginLifetime, http.SameSiteLaxMode), externalCookie("__Host-ovc_id_next", url.QueryEscape(in.Body.Next), accounts.ExternalLoginLifetime, http.SameSiteLaxMode)}, Cache: noStore}
	out.Body.URL = location
	return out, nil
}

func (r *router) externalCallback(ctx context.Context, in *externalCallback) (*externalRedirect, error) {
	out := &externalRedirect{Cache: noStore, Location: "/login?external=failed"}
	provider := r.auth.IdentityProviders[in.Provider]
	if provider == nil || len(in.State) > 128 {
		return out, nil
	}
	verifier, err := r.auth.Accounts.ConsumeExternalLogin(ctx, in.Provider, in.State, in.Browser)
	if err != nil {
		r.logger.LogAttrs(ctx, slog.LevelWarn, "auth.external.callback.failed", slog.String("stage", "attempt"), slog.String("kind", core.ErrorKind(err)))
		return out, nil
	}
	out.SetCookie = []string{externalCookie("__Host-ovc_id_browser", "", -time.Second, http.SameSiteLaxMode), externalCookie("__Host-ovc_id_ticket", "", -time.Second, http.SameSiteStrictMode)}
	if in.Code == "" || len(in.Code) > 4096 || len(in.Device) > 512 {
		return out, nil
	}
	subject, err := provider.Subject(ctx, in.State, verifier, in.Code, in.Device)
	if err != nil {
		r.logger.LogAttrs(ctx, slog.LevelWarn, "auth.external.callback.failed", slog.String("stage", "exchange"), slog.String("kind", core.ErrorKind(err)))
		return out, nil
	}
	complete := r.auth.Accounts.CompleteExternalLogin
	if r.push != nil {
		complete = r.auth.Accounts.PrepareExternalBrowserLogin
	}
	result, err := complete(ctx, in.Provider, subject)
	if err != nil {
		r.logger.LogAttrs(ctx, slog.LevelWarn, "auth.external.callback.failed", slog.String("stage", "account"), slog.String("kind", core.ErrorKind(err)))
		return out, nil
	}
	out.SetCookie = append(out.SetCookie, externalCookie("__Host-ovc_id_next", "", -time.Second, http.SameSiteLaxMode))
	if result.Handoff != "" {
		location := url.Values{"external": {"finish"}}
		if next, err := url.QueryUnescape(in.Next); err == nil && len(next) <= 1024 && strings.HasPrefix(next, "/") {
			location.Set("next", next)
		}
		out.Location = "/login?" + location.Encode()
		out.SetCookie = append(out.SetCookie, externalCookie(externalFinishCookie, result.Handoff, accounts.ExternalLoginLifetime, http.SameSiteStrictMode))
		return out, nil
	}
	if result.Session != nil {
		out.Location = "/"
		if next, err := url.QueryUnescape(in.Next); err == nil && len(next) <= 1024 && strings.HasPrefix(next, "/") {
			out.Location = "/login?next=" + url.QueryEscape(next)
		}
		out.SetCookie = append(out.SetCookie, refreshCookie(result.Session.RefreshCookie, result.Session.RefreshLifetime))
		return out, nil
	}
	out.Location = "/login?external=choose"
	out.SetCookie[1] = externalCookie("__Host-ovc_id_ticket", result.Ticket, accounts.ExternalLoginLifetime, http.SameSiteStrictMode)
	return out, nil
}

func (r *router) externalFinish(ctx context.Context, input *externalFinishInput) (*externalFinishOutput, error) {
	if r.push == nil || input.Handoff == "" {
		return nil, NewError(ctx, domain.ErrorSignInRefused)
	}
	previous, err := r.previousBrowserPush(ctx, input.Refresh)
	if err != nil {
		return nil, r.internal(ctx, "auth.external.finish.previous_session_failed", err)
	}
	signIn, err := r.auth.Accounts.FinishExternalBrowserLogin(ctx, input.Handoff, previous)
	if err != nil {
		return nil, r.loginError(ctx, err)
	}
	session := tokens(signIn)
	return &externalFinishOutput{
		SetCookie:    []string{session.SetCookie, externalCookie(externalFinishCookie, "", -time.Second, http.SameSiteStrictMode)},
		CacheControl: noStore, Body: session.Body,
	}, nil
}

func (r *router) externalLink(ctx context.Context, in *externalLink) (*acceptedOutput, error) {
	if err := requireJSON(ctx, in.ContentType); err != nil {
		return nil, err
	}
	if err := r.auth.Accounts.LinkExternalLogin(ctx, principalFrom(ctx), in.Ticket, in.Body.Password, in.Body.ConsentVersion); err != nil {
		return nil, r.flowError(ctx, "auth.external.link.failed", err)
	}
	return &acceptedOutput{CacheControl: noStore}, nil
}

type externalRegistrationSent struct {
	CacheControl string `header:"Cache-Control"`
	SetCookie    string `header:"Set-Cookie"`
}

func (r *router) externalRegister(ctx context.Context, in *externalSignUp) (*externalRegistrationSent, error) {
	if err := requireJSON(ctx, in.ContentType); err != nil {
		return nil, err
	}
	body := in.Body
	err := r.auth.Accounts.RegisterExternal(ctx, accounts.Registration{TermsVersion: body.TermsVersion, ConsentVersion: body.ConsentVersion, Role: body.Role, Name: body.Name, Email: body.Email, Language: body.Language, Timezone: body.Timezone, Consent: body.Consent, TutorCode: body.TutorCode}, in.Ticket, clientAddress(ctx))
	if err != nil {
		return nil, r.flowError(ctx, "auth.external.register.failed", err)
	}
	return &externalRegistrationSent{CacheControl: noStore, SetCookie: externalCookie("__Host-ovc_id_verify", in.Ticket, 24*time.Hour, http.SameSiteStrictMode)}, nil
}
