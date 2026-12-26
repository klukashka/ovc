package main

import (
	"crypto/tls"
	"crypto/x509"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"ovc/backend/internal/api"
	"ovc/backend/internal/core"
	"ovc/backend/internal/services/files"
	"ovc/backend/internal/services/meetings"
)

func whiteboardBridge(settings core.WhiteboardBridgeSettings, lifecycle *meetings.Lifecycle, storage *files.Service, logger *slog.Logger) (*http.Server, error) {
	if settings.Address == "" {
		return nil, nil
	}
	keypair, err := tls.LoadX509KeyPair(settings.Certificate, settings.Key)
	if err != nil {
		return nil, errors.New("load the whiteboard bridge TLS identity")
	}
	ca, err := os.ReadFile(filepath.Clean(settings.ClientCA))
	if err != nil {
		return nil, errors.New("read the whiteboard bridge client CA")
	}
	roots := x509.NewCertPool()
	if !roots.AppendCertsFromPEM(ca) {
		return nil, errors.New("parse the whiteboard bridge client CA")
	}
	return &http.Server{
		Addr: settings.Address, Handler: api.NewWhiteboardBridge(lifecycle, storage, logger),
		ReadHeaderTimeout: readHeaderTimeout, ReadTimeout: 20 * time.Second,
		WriteTimeout: 45 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: maxHeaderBytes,
		TLSConfig: &tls.Config{
			MinVersion: tls.VersionTLS13, ClientAuth: tls.RequireAndVerifyClientCert, ClientCAs: roots,
			Certificates: []tls.Certificate{keypair},
		},
	}, nil
}
