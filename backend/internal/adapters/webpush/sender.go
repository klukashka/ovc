package webpush

import (
	"bytes"
	"context"
	"crypto/tls"
	"errors"
	"io"
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"syscall"
	"time"

	"ovc/backend/internal/domain"
)

const (
	dialTimeout           = 2 * time.Second
	handshakeTimeout      = 2 * time.Second
	responseHeaderWait    = 3 * time.Second
	requestTimeout        = 5 * time.Second
	pushTTL               = "3600"
	maximumResponseBytes  = 4 * 1024
	maximumResponseHeader = 16 * 1024
)

var (
	ErrEndpointRefused = errors.New("endpoint_refused")
	ErrPrepareRequest  = errors.New("request_invalid")
	errAddressRefused  = errors.New("push address refused")
)

type Sender struct {
	transport http.RoundTripper
	signer    *VAPIDSigner
}

type outboundRequest struct {
	destination   string
	body          []byte
	authorization string
}

func NewSender(signer *VAPIDSigner) *Sender {
	dialer := &net.Dialer{Timeout: dialTimeout, ControlContext: controlPushConnection}
	transport := &http.Transport{
		DialContext:            dialer.DialContext,
		TLSClientConfig:        &tls.Config{MinVersion: tls.VersionTLS12},
		TLSHandshakeTimeout:    handshakeTimeout,
		ResponseHeaderTimeout:  responseHeaderWait,
		MaxResponseHeaderBytes: maximumResponseHeader,
		ForceAttemptHTTP2:      true,
		DisableCompression:     true,
	}
	return &Sender{signer: signer, transport: transport}
}

func (s *Sender) Prepare(endpoint string, payload, receiverKey, auth []byte, now time.Time) (domain.PushAttempt, error) {
	destination, _, err := domain.CanonicalPushEndpoint(endpoint)
	if err != nil {
		return nil, ErrEndpointRefused
	}
	body, err := Encrypt(payload, receiverKey, auth)
	if err != nil {
		return nil, ErrPrepareRequest
	}
	authorization, err := s.signer.Authorization(destination, now)
	if err != nil {
		return nil, ErrPrepareRequest
	}
	prepared := outboundRequest{destination: destination, body: body, authorization: authorization}
	return func(ctx context.Context, now time.Time) domain.PushDeliveryResult {
		return s.send(ctx, prepared, now)
	}, nil
}

func (s *Sender) send(ctx context.Context, prepared outboundRequest, now time.Time) (delivery domain.PushDeliveryResult) {
	if _, _, err := domain.CanonicalPushEndpoint(prepared.destination); err != nil {
		return domain.PushDeliveryResult{Code: domain.PushProviderPermanent}
	}
	ctx, cancel := context.WithTimeout(ctx, requestTimeout)
	defer cancel()
	request, err := http.NewRequestWithContext(
		ctx, http.MethodPost, prepared.destination, bytes.NewReader(prepared.body),
	)
	if err != nil {
		return domain.PushDeliveryResult{Code: domain.PushProviderPermanent}
	}
	request.Header.Set("Authorization", prepared.authorization)
	request.Header.Set("Content-Encoding", ContentEncoding)
	request.Header.Set("Content-Type", "application/octet-stream")
	request.Header.Set("TTL", pushTTL)
	request.Header.Set("Urgency", "normal")

	response, err := s.transport.RoundTrip(request)
	if err != nil {
		return domain.PushDeliveryResult{Code: domain.PushTransportFailed}
	}
	defer func() {
		if err := response.Body.Close(); err != nil && delivery.Code == domain.PushDelivered {
			delivery.Code = domain.PushTransportFailed
		}
	}()
	delivery = deliveryResult(response.StatusCode, response.Header.Get("Retry-After"), now)
	if delivery.Code != domain.PushDelivered {
		return delivery
	}
	read, err := io.Copy(io.Discard, io.LimitReader(response.Body, maximumResponseBytes+1))
	switch {
	case err != nil:
		return domain.PushDeliveryResult{Code: domain.PushTransportFailed, StatusClass: response.StatusCode / 100}
	case read > maximumResponseBytes:
		return domain.PushDeliveryResult{Code: domain.PushResponseTooLarge, StatusClass: response.StatusCode / 100}
	default:
		return delivery
	}
}

func deliveryResult(status int, retryAfter string, now time.Time) domain.PushDeliveryResult {
	result := domain.PushDeliveryResult{StatusClass: status / 100, Code: domain.PushProviderPermanent}
	switch status {
	case http.StatusCreated, http.StatusAccepted:
		result.Code = domain.PushDelivered
	case http.StatusNotFound, http.StatusGone:
		result.Code = domain.PushSubscriptionGone
	case http.StatusForbidden:
		result.Code = domain.PushVAPIDRejected
	default:
		switch result.StatusClass {
		case 3:
			result.Code = domain.PushProviderRedirect
		case 5:
			result.Code = domain.PushProviderRetry
		}
		if status == http.StatusTooManyRequests {
			result.Code = domain.PushProviderRetry
		}
		if result.Code == domain.PushProviderRetry {
			result.RetryAfter = retryDelay(retryAfter, now)
		}
	}
	return result
}

func retryDelay(value string, now time.Time) time.Duration {
	seconds, err := strconv.ParseUint(value, 10, 64)
	if err == nil {
		maximum := uint64(domain.OutboxMaxRetryDelay / time.Second)
		return time.Duration(min(seconds, maximum)) * time.Second
	}
	instant, err := http.ParseTime(value)
	if err != nil {
		return 0
	}
	return min(max(instant.Sub(now), 0), domain.OutboxMaxRetryDelay)
}

var forbiddenV4 = []netip.Prefix{
	netip.MustParsePrefix("0.0.0.0/8"),
	netip.MustParsePrefix("100.64.0.0/10"),
	netip.MustParsePrefix("192.0.0.0/24"),
	netip.MustParsePrefix("192.0.2.0/24"),
	netip.MustParsePrefix("192.88.99.0/24"),
	netip.MustParsePrefix("198.18.0.0/15"),
	netip.MustParsePrefix("198.51.100.0/24"),
	netip.MustParsePrefix("203.0.113.0/24"),
	netip.MustParsePrefix("240.0.0.0/4"),
}

var publicV6 = netip.MustParsePrefix("2000::/3")

var forbiddenV6 = []netip.Prefix{
	netip.MustParsePrefix("2001::/23"),
	netip.MustParsePrefix("2001:db8::/32"),
	netip.MustParsePrefix("2002::/16"),
	netip.MustParsePrefix("3fff::/20"),
}

func controlPushConnection(_ context.Context, network, address string, _ syscall.RawConn) error {
	if network != "tcp4" && network != "tcp6" {
		return errAddressRefused
	}
	socket, err := netip.ParseAddrPort(address)
	if err != nil || socket.Port() != 443 || !allowedPushIP(socket.Addr()) {
		return errAddressRefused
	}
	return nil
}

func allowedPushIP(address netip.Addr) bool {
	if address.Is4In6() || address.Zone() != "" {
		return false
	}
	address = address.Unmap()
	if !address.IsGlobalUnicast() || address.IsPrivate() || address.IsLinkLocalUnicast() {
		return false
	}
	prefixes := forbiddenV4
	if address.Is6() {
		if !publicV6.Contains(address) {
			return false
		}
		prefixes = forbiddenV6
	}
	for _, prefix := range prefixes {
		if prefix.Contains(address) {
			return false
		}
	}
	return true
}
