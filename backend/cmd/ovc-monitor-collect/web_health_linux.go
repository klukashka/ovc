package main

import (
	"bytes"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"syscall"
	"time"
)

const webHealthLimit = 128
const webHealthMaxAge = 150 * time.Second

type webHealth struct {
	At  int64  `json:"at"`
	Web *int64 `json:"web"`
}

func readWebHealth(path string, now time.Time) (result *webHealth) {
	if path == "" {
		return nil
	}
	root, err := os.OpenRoot(filepath.Dir(path))
	if err != nil {
		return nil
	}
	defer func() {
		if err := root.Close(); err != nil {
			result = nil
		}
	}()
	file, err := root.OpenFile(filepath.Base(path), os.O_RDONLY|syscall.O_NONBLOCK|syscall.O_NOFOLLOW, 0)
	if err != nil {
		return nil
	}
	defer func() {
		if err := file.Close(); err != nil {
			result = nil
		}
	}()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() > webHealthLimit {
		return nil
	}
	raw, err := io.ReadAll(io.LimitReader(file, webHealthLimit+1))
	if err != nil || len(raw) > webHealthLimit {
		return nil
	}
	return parseWebHealth(raw, now)
}

func parseWebHealth(raw []byte, now time.Time) *webHealth {
	decoder := json.NewDecoder(bytes.NewReader(raw))
	if token, err := decoder.Token(); err != nil || token != json.Delim('{') {
		return nil
	}
	var sample webHealth
	for range 2 {
		key, err := decoder.Token()
		if err != nil {
			return nil
		}
		switch {
		case key == "at" && sample.At == 0:
			if decoder.Decode(&sample.At) != nil || sample.At <= 0 {
				return nil
			}
		case key == "web" && sample.Web == nil:
			if decoder.Decode(&sample.Web) != nil || sample.Web == nil {
				return nil
			}
		default:
			return nil
		}
	}
	if token, err := decoder.Token(); err != nil || token != json.Delim('}') {
		return nil
	}
	if _, err := decoder.Token(); err != io.EOF {
		return nil
	}
	age := now.Sub(time.Unix(sample.At, 0))
	if age < 0 || age >= webHealthMaxAge || *sample.Web != 0 && *sample.Web != 2 {
		return nil
	}
	return &sample
}
