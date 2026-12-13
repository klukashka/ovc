package bankimport

import (
	"errors"
	"io"
	"os"
	"strings"
	"syscall"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/services/files"
)

var ErrResourceFile = errors.New("invalid bank resource file")

func InspectTaskResources(root *os.Root, blocks [][]string) ([][]files.OperatorResource, error) {
	if root == nil || len(blocks) > domain.BankTaskMaxBlocks {
		return nil, ErrResourceFile
	}
	resources := make([][]files.OperatorResource, len(blocks))
	remaining := int64(domain.BankImportTaskResourceMaxBytes)
	for i, names := range blocks {
		if len(names) > domain.BankImportBlockResourceLimit {
			return nil, ErrResourceFile
		}
		for _, name := range names {
			data, err := readResource(root, name, min(remaining, domain.BankImportResourceMaxBytes))
			if err != nil {
				return nil, err
			}
			resource, err := files.InspectOperatorResource(name, data)
			if err != nil {
				return nil, err
			}
			remaining -= int64(len(data))
			resources[i] = append(resources[i], resource)
		}
	}
	return resources, nil
}

func readResource(root *os.Root, name string, limit int64) (data []byte, err error) {
	if !validPictureName(name) || strings.ContainsAny(name, "\\:") {
		return nil, ErrResourceFile
	}
	before, err := root.Lstat(name)
	if err != nil || !before.Mode().IsRegular() {
		return nil, ErrResourceFile
	}
	if before.Size() > limit {
		return nil, files.ErrTooLarge
	}
	f, err := root.OpenFile(name, os.O_RDONLY|syscall.O_NONBLOCK|syscall.O_NOFOLLOW, 0)
	if err != nil {
		return nil, ErrResourceFile
	}
	defer closeWith(&err, f)
	opened, err := f.Stat()
	if err != nil || !opened.Mode().IsRegular() || !os.SameFile(before, opened) || opened.Size() != before.Size() {
		return nil, ErrResourceFile
	}
	data, err = io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil || int64(len(data)) != opened.Size() {
		return nil, ErrResourceFile
	}
	return data, nil
}
