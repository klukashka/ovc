package bankimport

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"strings"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/services/files"
)

const (
	pictureFolderSuffix  = ".pictures"
	pictureNameMaxBytes  = 255
	pictureReadAllowance = 1
)

type pictureFolder struct {
	root *os.Root
}

func openPictureFolder(directory *os.Root, file string) (*pictureFolder, error) {
	path := file + pictureFolderSuffix
	info, err := directory.Lstat(path)
	if errors.Is(err, fs.ErrNotExist) {
		return &pictureFolder{}, nil
	}
	if err != nil || info.Mode()&fs.ModeSymlink != 0 || !info.IsDir() {
		return nil, ErrPictureFolder
	}
	root, err := directory.OpenRoot(path)
	if err != nil {
		return nil, ErrPictureFolder
	}
	opened, err := root.Stat(".")
	if err != nil || !os.SameFile(info, opened) {
		return nil, errors.Join(ErrPictureFolder, root.Close())
	}
	return &pictureFolder{root: root}, nil
}

func (f *pictureFolder) Close() error {
	if f.root == nil {
		return nil
	}
	return f.root.Close()
}

func closeWith(err *error, closer io.Closer) {
	if closeErr := closer.Close(); closeErr != nil {
		*err = errors.Join(*err, fmt.Errorf("close an operator file: %w", closeErr))
	}
}

func validPictureName(name string) bool {
	return name != "" && len(name) <= pictureNameMaxBytes && name != "." && name != ".." && !strings.ContainsAny(name, "/\x00") &&
		!strings.Contains(name, "..")
}

func (f *pictureFolder) read(name string) ([]byte, domain.BankImportSkip, bool) {
	if !validPictureName(name) {
		return nil, domain.BankSkipPictureName, false
	}
	if f.root == nil {
		return nil, domain.BankSkipPictureMissing, false
	}
	info, err := f.root.Lstat(name)
	if err != nil {
		return nil, domain.BankSkipPictureMissing, false
	}
	if info.Mode()&fs.ModeSymlink != 0 || !info.Mode().IsRegular() {
		return nil, domain.BankSkipPictureName, false
	}
	if info.Size() > domain.BankImportPictureMaxBytes {
		return nil, domain.BankSkipPictureLarge, false
	}
	file, err := f.root.Open(name)
	if err != nil {
		return nil, domain.BankSkipPictureMissing, false
	}
	opened, err := file.Stat()
	if err != nil || !os.SameFile(info, opened) {
		if closeErr := file.Close(); closeErr != nil {
			return nil, domain.BankSkipPictureMissing, false
		}
		return nil, domain.BankSkipPictureName, false
	}
	data, err := io.ReadAll(io.LimitReader(file, domain.BankImportPictureMaxBytes+pictureReadAllowance))
	if closeErr := file.Close(); err != nil || closeErr != nil {
		return nil, domain.BankSkipPictureMissing, false
	}
	if len(data) > domain.BankImportPictureMaxBytes {
		return nil, domain.BankSkipPictureLarge, false
	}
	return data, "", true
}

func (f *pictureFolder) readResources(blocks []importBlock) ([][]files.OperatorResource, error) {
	names := make([][]string, len(blocks))
	hasResources := false
	for i, block := range blocks {
		names[i] = block.Resources
		for _, name := range block.Resources {
			if !validPictureName(name) || strings.ContainsAny(name, "\\:") || strings.ContainsFunc(name, domain.ControlOrFormat) {
				return nil, skipped(domain.BankSkipPictureName)
			}
			hasResources = true
		}
	}
	if !hasResources {
		return nil, nil
	}
	resources, err := InspectTaskResources(f.root, names)
	switch {
	case errors.Is(err, ErrResourceFile):
		return nil, skipped(domain.BankSkipPictureMissing)
	case errors.Is(err, files.ErrTooLarge):
		return nil, skipped(domain.BankSkipPictureLarge)
	case err != nil:
		return nil, skipped(domain.BankSkipPictureType)
	}
	return resources, nil
}
