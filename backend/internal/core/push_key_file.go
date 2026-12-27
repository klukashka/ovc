package core

import (
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"io"
	"os"
	"path/filepath"
)

const (
	webPushKeyMode        = 0o600
	maximumWebPushKeySize = 128
)

var errWebPushKeyFile = errors.New("invalid Web Push key file")

func webPushKeyPath(path string) (string, string, error) {
	if path == "" {
		return "", "", errWebPushKeyFile
	}
	absolute, err := filepath.Abs(path)
	if err != nil {
		return "", "", errWebPushKeyFile
	}
	directory, err := filepath.EvalSymlinks(filepath.Dir(absolute))
	if err != nil {
		return "", "", errWebPushKeyFile
	}
	for ancestor := directory; ; ancestor = filepath.Dir(ancestor) {
		if _, err := os.Lstat(filepath.Join(ancestor, ".git")); !errors.Is(err, os.ErrNotExist) {
			return "", "", errWebPushKeyFile
		}
		if filepath.Dir(ancestor) == ancestor {
			break
		}
	}
	return directory, filepath.Base(absolute), nil
}

func ownerOnlyPushKey(mode os.FileMode) bool {
	return mode.IsRegular() && mode.Perm()&0o077 == 0
}

func readWebPushKey(path string) (key Secret, failure error) {
	directory, name, err := webPushKeyPath(path)
	if err != nil {
		return Secret{}, err
	}
	root, err := os.OpenRoot(directory)
	if err != nil {
		return Secret{}, errWebPushKeyFile
	}
	defer func() {
		if err := root.Close(); err != nil && failure == nil {
			key, failure = Secret{}, errWebPushKeyFile
		}
	}()
	info, err := root.Lstat(name)
	if err != nil || !ownerOnlyPushKey(info.Mode()) {
		return Secret{}, errWebPushKeyFile
	}
	file, err := root.Open(name)
	if err != nil {
		return Secret{}, errWebPushKeyFile
	}
	defer func() {
		if err := file.Close(); err != nil && failure == nil {
			key, failure = Secret{}, errWebPushKeyFile
		}
	}()
	current, err := file.Stat()
	if err != nil || !os.SameFile(info, current) || !ownerOnlyPushKey(current.Mode()) {
		return Secret{}, errWebPushKeyFile
	}
	data, err := io.ReadAll(io.LimitReader(file, maximumWebPushKeySize+1))
	if err != nil || len(data) > maximumWebPushKeySize {
		return Secret{}, errWebPushKeyFile
	}
	return NewSecret(string(data)), nil
}

func GenerateWebPushKey(path string) (public string, failure error) {
	directory, name, err := webPushKeyPath(path)
	if err != nil {
		return "", err
	}
	root, err := os.OpenRoot(directory)
	if err != nil {
		return "", errWebPushKeyFile
	}
	defer func() {
		if err := root.Close(); err != nil && failure == nil {
			public, failure = "", errWebPushKeyFile
		}
	}()
	key, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		return "", errors.New("could not generate a Web Push key")
	}
	file, err := root.OpenFile(name, os.O_WRONLY|os.O_CREATE|os.O_EXCL, webPushKeyMode)
	if err != nil {
		return "", errWebPushKeyFile
	}
	encoded := base64.RawURLEncoding.EncodeToString(key.Bytes())
	_, writeErr := io.WriteString(file, encoded+"\n")
	closeErr := file.Close()
	if writeErr != nil || closeErr != nil {
		return "", errors.New("could not write the new Web Push key file")
	}
	return base64.RawURLEncoding.EncodeToString(key.PublicKey().Bytes()), nil
}
