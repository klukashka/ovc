package api

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humago"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/schemas"
	"ovc/backend/internal/services/notifications"
)

const (
	pushSubscriptionPath = "/api/v1/push/subscription"
	pushBodyLimit        = 4 << 10
)

type pushSubscriptionInput struct {
	Body schemas.PushSubscriptionRequest
}

type pushStatusInput struct {
	EndpointDigest string `header:"X-OVC-Push-Endpoint-Digest" doc:"Optional lowercase hexadecimal SHA-256 of the canonical browser push endpoint"`
	BindingDigest  string `header:"X-OVC-Push-Binding-Digest" doc:"Optional lowercase hexadecimal SHA-256 of the concatenated raw endpoint digest, browser public key and auth secret. Requires X-OVC-Push-Endpoint-Digest"`
}

type pushSubscriptionOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         schemas.PushSubscriptionStatus
}

type pushWriteOutput struct {
	CacheControl string `header:"Cache-Control"`
}

func (r *router) registerPushRoutes() {
	r.api.UseMiddleware(func(ctx huma.Context, next func(huma.Context)) {
		if ctx.Operation().Path == pushSubscriptionPath {
			ctx.SetHeader("Cache-Control", noStore)
		}
		next(ctx)
	})

	read := operation("push-subscription-get", http.MethodGet, pushSubscriptionPath)
	read.Errors = errorsOf(http.StatusBadRequest, http.StatusUnauthorized, http.StatusForbidden)
	register(r, read, AudienceUser, r.pushSubscription)

	put := operation("push-subscription-put", http.MethodPut, pushSubscriptionPath)
	put.DefaultStatus = http.StatusNoContent
	put.MaxBodyBytes = pushBodyLimit + 1
	put.Middlewares = append(put.Middlewares, r.checkPushBody)
	put.Errors = errorsOf(http.StatusBadRequest, http.StatusUnauthorized, http.StatusForbidden, http.StatusConflict,
		http.StatusRequestEntityTooLarge, http.StatusUnsupportedMediaType, http.StatusUnprocessableEntity, http.StatusTooManyRequests)
	register(r, put, AudienceUser, r.registerPushSubscription)

	remove := operation("push-subscription-delete", http.MethodDelete, pushSubscriptionPath)
	remove.DefaultStatus = http.StatusNoContent
	remove.Errors = errorsOf(http.StatusUnauthorized, http.StatusForbidden)
	register(r, remove, AudienceUser, r.unregisterPushSubscription)
}

func (r *router) pushSubscription(ctx context.Context, input *pushStatusInput) (*pushSubscriptionOutput, error) {
	endpoint, endpointOK := decodePushDigest(input.EndpointDigest)
	binding, bindingOK := decodePushDigest(input.BindingDigest)
	if !endpointOK || !bindingOK || (binding != nil && endpoint == nil) {
		return nil, NewError(ctx, domain.ErrorBadRequest)
	}
	subscribed, err := r.push.Subscribed(ctx, principalFrom(ctx), endpoint, binding)
	if err != nil {
		return nil, r.flowError(ctx, "push.subscription_read_failed", err)
	}
	return &pushSubscriptionOutput{CacheControl: noStore, Body: schemas.PushSubscriptionStatus{Subscribed: subscribed}}, nil
}

func decodePushDigest(value string) ([]byte, bool) {
	if value == "" {
		return nil, true
	}
	var decoded [sha256.Size]byte
	if len(value) != hex.EncodedLen(len(decoded)) {
		return nil, false
	}
	if _, err := hex.Decode(decoded[:], []byte(value)); err != nil || hex.EncodeToString(decoded[:]) != value {
		return nil, false
	}
	return decoded[:], true
}

func (r *router) registerPushSubscription(ctx context.Context, input *pushSubscriptionInput) (*pushWriteOutput, error) {
	err := r.push.Register(ctx, principalFrom(ctx), notifications.PushRegistration{
		Endpoint: input.Body.Endpoint, P256DH: input.Body.Keys.P256DH, Auth: input.Body.Keys.Auth,
	})
	if errors.Is(err, notifications.ErrPushSubscriptionConflict) {
		return nil, NewError(ctx, domain.ErrorConflict)
	}
	if err != nil {
		return nil, r.flowError(ctx, "push.subscription_write_failed", err)
	}
	return &pushWriteOutput{CacheControl: noStore}, nil
}

func (r *router) unregisterPushSubscription(ctx context.Context, _ *struct{}) (*pushWriteOutput, error) {
	if err := r.push.Unregister(ctx, principalFrom(ctx)); err != nil {
		return nil, r.flowError(ctx, "push.subscription_delete_failed", err)
	}
	return &pushWriteOutput{CacheControl: noStore}, nil
}

func (r *router) checkPushBody(ctx huma.Context, next func(huma.Context)) {
	request, writer := humago.Unwrap(ctx)
	request.Body = http.MaxBytesReader(writer, request.Body, pushBodyLimit)
	data, err := io.ReadAll(request.Body)
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		r.writeError(ctx, domain.ErrorPayloadTooLarge)
		return
	}
	if err != nil {
		r.writeError(ctx, domain.ErrorBadRequest)
		return
	}
	if err := requireJSON(ctx.Context(), request.Header.Get("Content-Type")); err != nil {
		r.writeError(ctx, domain.ErrorUnsupportedMediaType)
		return
	}
	original := request.Body
	request.Body = io.NopCloser(bytes.NewReader(data))
	defer func() { request.Body = original }()
	next(ctx)
}
