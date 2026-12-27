package schemas

import (
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"

	"ovc/backend/internal/domain"
)

const RefreshCookieName = "__Host-ovc_refresh"

func RefreshCookie(value string, lifetime time.Duration) string {
	cookie := http.Cookie{
		Name: RefreshCookieName, Value: value, Path: "/", MaxAge: int(lifetime.Seconds()),
		Secure: true, HttpOnly: true, SameSite: http.SameSiteStrictMode,
	}
	return cookie.String()
}

func ClearedRefreshCookie() string {
	cookie := http.Cookie{Name: RefreshCookieName, Value: "", Path: "/", MaxAge: -1, Secure: true, HttpOnly: true, SameSite: http.SameSiteStrictMode}
	return cookie.String()
}

type LoginRequest struct {
	Email    string `json:"email" minLength:"3" maxLength:"254"`
	Password string `json:"password" minLength:"1" maxLength:"128"`
}

type AccessToken struct {
	AccessToken string `json:"access_token"`
	ExpiresIn   int64  `json:"expires_in"`
}

type Me struct {
	ExternalConsentCurrent bool                `json:"external_consent_current,omitempty"`
	PasswordSetupRequired  bool                `json:"password_setup_required,omitempty"`
	ID                     string              `json:"id" format:"uuid"`
	Role                   domain.Role         `json:"role" enum:"tutor,student"`
	State                  domain.AccountState `json:"state" enum:"unverified,active"`
	Email                  string              `json:"email"`
	EmailVerified          bool                `json:"email_verified"`
	Name                   string              `json:"name"`
	Language               domain.Language     `json:"language" enum:"ru,en"`
	Timezone               string              `json:"timezone"`
	Theme                  domain.Theme        `json:"theme" enum:"light,dark,system"`
	AvatarID               *string             `json:"avatar_id" format:"uuid" nullable:"true"`
	ReclaimPending         bool                `json:"reclaim_pending"`
	WebPush                *WebPush            `json:"web_push"`
	Bio                    *string             `json:"bio,omitempty"`
	Subjects               *[]string           `json:"subjects,omitempty"`
}

func (Me) TransformSchema(_ huma.Registry, schema *huma.Schema) *huma.Schema {
	push := schema.Properties["web_push"]
	if push == nil || push.Ref == "" {
		panic("the current profile schema lost its Web Push reference")
	}
	schema.Properties["web_push"] = &huma.Schema{OneOf: []*huma.Schema{push, {Type: "null"}}}
	return schema
}

type RegisterRequest struct {
	TermsVersion   string          `json:"terms_version" maxLength:"32"`
	ConsentVersion string          `json:"consent_version" maxLength:"32"`
	Role           domain.Role     `json:"role" enum:"tutor,student"`
	Name           string          `json:"name" maxLength:"400"`
	Email          string          `json:"email" maxLength:"254"`
	Password       string          `json:"password" maxLength:"512"`
	Language       domain.Language `json:"language" enum:"ru,en"`
	Timezone       string          `json:"timezone"`
	Consent        bool            `json:"consent"`
	TutorCode      *string         `json:"tutor_code,omitempty" maxLength:"64"`
}

type VerifyEmailRequest struct {
	Token       string  `json:"token" maxLength:"64"`
	NewPassword *string `json:"new_password,omitempty" maxLength:"512"`
}

type EmailConfirmed struct {
	Outcome     *domain.LinkOutcome `json:"outcome" enum:"choice_required,linked,request_sent,code_invalid" nullable:"true"`
	AccessToken string              `json:"access_token,omitempty"`
	ExpiresIn   int64               `json:"expires_in,omitempty"`
}

type ResendConfirmationRequest struct {
	Email *string `json:"email,omitempty" maxLength:"254"`
}

type ForgotPasswordRequest struct {
	Email string `json:"email" maxLength:"254"`
}

type ResetPasswordRequest struct {
	DisconnectExternal bool   `json:"disconnect_external,omitempty"`
	Token              string `json:"token" maxLength:"64"`
	NewPassword        string `json:"new_password" maxLength:"512"`
}

type PasswordReset struct {
	Outcome *domain.LinkOutcome `json:"outcome" enum:"choice_required" nullable:"true"`
}

type ChangePasswordRequest struct {
	CurrentPassword string `json:"current_password" maxLength:"512"`
	NewPassword     string `json:"new_password" maxLength:"512"`
}

type DeleteAccountRequest struct {
	Password string `json:"password" maxLength:"512"`
}
