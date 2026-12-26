package core

import (
	"net/netip"
	"path/filepath"
)

const (
	varWhiteboardAddress     = "OVC_WHITEBOARD_BRIDGE_ADDR"
	varWhiteboardCertificate = "OVC_WHITEBOARD_BRIDGE_CERT_FILE"
	varWhiteboardKey         = "OVC_WHITEBOARD_BRIDGE_KEY_FILE"
	varWhiteboardClientCA    = "OVC_WHITEBOARD_BRIDGE_CLIENT_CA_FILE"
)

type WhiteboardBridgeSettings struct {
	Address     string
	Certificate string
	Key         string
	ClientCA    string
}

func whiteboardBridgeVariables() []string {
	return []string{varWhiteboardAddress, varWhiteboardCertificate, varWhiteboardKey, varWhiteboardClientCA}
}

func (s *Settings) loadWhiteboardBridge(lookup Lookup) []error {
	address, _ := lookup(varWhiteboardAddress)
	certificate, _ := lookup(varWhiteboardCertificate)
	key, _ := lookup(varWhiteboardKey)
	ca, _ := lookup(varWhiteboardClientCA)
	if address == "" && certificate == "" && key == "" && ca == "" {
		return nil
	}
	bind, err := netip.ParseAddrPort(address)
	if err != nil || bind.Port() == 0 || (!bind.Addr().IsPrivate() && !bind.Addr().IsLoopback()) {
		return []error{&SettingsError{Variable: varWhiteboardAddress, Problem: "must bind to an explicit private or loopback address and port"}}
	}
	for _, option := range []struct{ variable, path string }{
		{varWhiteboardCertificate, certificate}, {varWhiteboardKey, key}, {varWhiteboardClientCA, ca},
	} {
		if !filepath.IsAbs(option.path) {
			return []error{&SettingsError{Variable: option.variable, Problem: "must be an absolute local PEM path"}}
		}
	}
	if s.MeetingProvider != MeetingProviderBBB {
		return []error{&SettingsError{Variable: varWhiteboardAddress, Problem: "requires the BBB provider"}}
	}
	s.WhiteboardBridge = WhiteboardBridgeSettings{Address: address, Certificate: certificate, Key: key, ClientCA: ca}
	return nil
}
