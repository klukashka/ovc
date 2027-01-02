package mail

import (
	"bytes"
	"crypto/x509"
	"encoding/pem"
	"errors"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/emersion/go-msgauth/dkim"
)

var errDKIM = errors.New("cannot initialize DKIM signing")
var dnsLabel = regexp.MustCompile("^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$")

type DKIM struct {
	from    string
	options dkim.SignOptions
}

func LoadDKIM(from, selector, path string) (*DKIM, error) {
	if selector == "" && path == "" {
		return nil, nil
	}
	_, domain, ok := strings.Cut(from, "@")
	if !ok || !dnsLabel.MatchString(selector) || !filepath.IsAbs(path) || len(selector+"._domainkey."+domain) > 253 {
		return nil, errDKIM
	}
	for label := range strings.SplitSeq(domain, ".") {
		if !dnsLabel.MatchString(label) {
			return nil, errDKIM
		}
	}
	data, err := readKey(path)
	if err != nil {
		return nil, err
	}
	defer clear(data)
	block, rest := pem.Decode(data)
	if block == nil || block.Type != "RSA PRIVATE KEY" || len(bytes.TrimSpace(rest)) != 0 {
		return nil, errDKIM
	}
	defer clear(block.Bytes)
	key, err := x509.ParsePKCS1PrivateKey(block.Bytes)
	if err != nil || key.N.BitLen() < 2048 {
		return nil, errDKIM
	}
	return &DKIM{from: from, options: dkim.SignOptions{
		Domain: strings.ToLower(domain), Selector: selector, Signer: key,
		HeaderCanonicalization: dkim.CanonicalizationRelaxed, BodyCanonicalization: dkim.CanonicalizationRelaxed,
	}}, nil
}

func privateKeyMode(mode os.FileMode) bool {
	return mode.IsRegular() && mode.Perm()&0o077 == 0
}

func readKey(path string) (data []byte, failure error) {
	root, err := os.OpenRoot(filepath.Dir(path))
	if err != nil {
		return nil, errDKIM
	}
	defer func() {
		if root.Close() != nil {
			failure = errDKIM
		}
	}()
	name := filepath.Base(path)
	info, err := root.Lstat(name)
	if err != nil || !privateKeyMode(info.Mode()) {
		return nil, errDKIM
	}
	file, err := root.Open(name)
	if err != nil {
		return nil, errDKIM
	}
	defer func() {
		if file.Close() != nil {
			failure = errDKIM
		}
	}()
	actual, err := file.Stat()
	if err != nil || !os.SameFile(info, actual) || !privateKeyMode(actual.Mode()) {
		return nil, errDKIM
	}
	const limit = 16384
	data, err = io.ReadAll(io.LimitReader(file, limit+1))
	if err != nil || len(data) > limit {
		return nil, errDKIM
	}
	return data, nil
}

func (d *DKIM) Compose(from string, message Message) ([]byte, error) {
	payload, err := compose(from, message)
	if err != nil || d == nil {
		return payload, err
	}
	if d.from != from || message.Unsubscribe != "" && !strings.HasPrefix(message.Unsubscribe, "https://") {
		return nil, ErrInvalidMessage
	}
	var signed bytes.Buffer
	if err := dkim.Sign(&signed, bytes.NewReader(payload), &d.options); err != nil {
		return nil, errors.New("DKIM signing failed")
	}
	return signed.Bytes(), nil
}
