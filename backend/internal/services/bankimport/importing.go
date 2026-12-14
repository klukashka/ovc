package bankimport

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/library"
)

const importReaderBytes = 64 << 10

type ImportRequest struct {
	File     string
	Run      *domain.BankImportRunID
	Operator string
}

type ImportResult struct {
	Run             domain.BankImportRunID
	Imported        int64
	Updated         int64
	Unchanged       int64
	Skipped         int64
	SkippedByReason map[domain.BankImportSkip]int64
	PicturesStaged  int64
}

type lineOutcome int

const (
	outcomeImported lineOutcome = iota
	outcomeUpdated
	outcomeUnchanged
	outcomeSkipped
)

type recorded struct {
	outcome lineOutcome
	reason  domain.BankImportSkip
	staged  int64
}

type nodeKey struct {
	kind   domain.BankNodeKind
	parent domain.BankNodeID
	slug   string
}

type taxonomy map[nodeKey]repositories.BankImportNode

func (s *Service) Import(ctx context.Context, request ImportRequest) (result ImportResult, err error) {
	directory, name, err := openParent(request.File)
	if err != nil {
		return ImportResult{}, err
	}
	defer closeWith(&err, directory)
	file, err := openRegular(directory, name)
	if err != nil {
		return ImportResult{}, err
	}
	defer closeWith(&err, file)
	folder, err := openPictureFolder(directory, name)
	if err != nil {
		return ImportResult{}, err
	}
	defer closeWith(&err, folder)
	digest, err := fileDigest(file)
	if err != nil {
		return ImportResult{}, err
	}
	run, done, err := s.beginRun(ctx, request, digest)
	if err != nil {
		return ImportResult{}, err
	}
	tree, err := s.taxonomy(ctx)
	if err != nil {
		return ImportResult{Run: run}, err
	}
	reader := bufio.NewReaderSize(file, importReaderBytes)
	for number := int64(1); ; number++ {
		raw, tooLong, err := readLine(reader, domain.BankImportMaxLineBytes)
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return ImportResult{Run: run}, fmt.Errorf("%w: %w", ErrImportFile, err)
		}
		if number <= done || (!tooLong && len(bytes.TrimSpace(raw)) == 0) {
			continue
		}
		if err := s.importLine(ctx, run, number, raw, tooLong, tree, folder); err != nil {
			return ImportResult{Run: run}, err
		}
	}
	return s.finishRun(ctx, run)
}

func openParent(path string) (*os.Root, string, error) {
	directory, err := os.OpenRoot(filepath.Dir(path))
	if err != nil {
		return nil, "", ErrImportFile
	}
	return directory, filepath.Base(path), nil
}

func openRegular(directory *os.Root, name string) (*os.File, error) {
	file, err := directory.Open(name)
	if err != nil {
		return nil, ErrImportFile
	}
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() {
		return nil, errors.Join(ErrImportFile, file.Close())
	}
	return file, nil
}

func fileDigest(file *os.File) ([]byte, error) {
	hash := sha256.New()
	if _, err := io.Copy(hash, file); err != nil {
		return nil, fmt.Errorf("%w: %w", ErrImportFile, err)
	}
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		return nil, fmt.Errorf("%w: %w", ErrImportFile, err)
	}
	return hash.Sum(nil), nil
}

func (s *Service) beginRun(ctx context.Context, request ImportRequest, digest []byte) (domain.BankImportRunID, int64, error) {
	if request.Run == nil {
		run, err := core.NewID[domain.BankImportRunID](s.deps.Random)
		if err != nil {
			return run, 0, err
		}
		return run, 0, s.write(ctx, func(repos repositories.Repositories, now time.Time) error {
			return repos.BankImport.CreateRun(ctx, run, request.Operator, digest, now)
		})
	}
	var done int64
	err := s.write(ctx, func(repos repositories.Repositories, _ time.Time) error {
		progress, err := repos.BankImport.LockRun(ctx, *request.Run)
		if errors.Is(err, repositories.ErrNotFound) {
			return ErrUnknownRun
		}
		if err != nil {
			return err
		}
		if progress.Finished {
			return ErrRunFinished
		}
		if !bytes.Equal(progress.FileDigest, digest) {
			return ErrRunFile
		}
		done = progress.LinesDone
		return nil
	})
	return *request.Run, done, err
}

func (s *Service) taxonomy(ctx context.Context) (taxonomy, error) {
	rows, err := s.deps.Store.Repositories().BankImport.Nodes(ctx)
	if err != nil {
		return nil, err
	}
	tree := make(taxonomy, len(rows))
	for _, row := range rows {
		var parent domain.BankNodeID
		if row.ParentID != nil {
			parent = *row.ParentID
		}
		tree[nodeKey{kind: row.Kind, parent: parent, slug: row.Slug}] = row
	}
	return tree, nil
}

func (t taxonomy) place(slugs placeSlugs) (domain.BankPlace, error) {
	subject, found := t[nodeKey{kind: domain.BankNodeSubject, slug: slugs.subject}]
	if !found {
		return domain.BankPlace{}, skipped(domain.BankSkipUnknownNode)
	}
	section, found := t[nodeKey{kind: domain.BankNodeSection, parent: subject.ID, slug: slugs.section}]
	if !found {
		return domain.BankPlace{}, skipped(domain.BankSkipUnknownNode)
	}
	topic, found := t[nodeKey{kind: domain.BankNodeTopic, parent: section.ID, slug: slugs.topic}]
	if !found {
		return domain.BankPlace{}, skipped(domain.BankSkipUnknownNode)
	}
	place := domain.BankPlace{Subject: subject.ID, Section: section.ID, Topic: topic.ID, Part: slugs.part, Line: slugs.line}
	if slugs.exam != nil {
		exam, found := t[nodeKey{kind: domain.BankNodeExam, slug: *slugs.exam}]
		if !found {
			return domain.BankPlace{}, skipped(domain.BankSkipUnknownNode)
		}
		place.Exam = &exam.ID
	}
	return place, nil
}

func (s *Service) importLine(
	ctx context.Context, run domain.BankImportRunID, number int64, raw []byte, tooLong bool, tree taxonomy, folder *pictureFolder,
) error {
	if tooLong {
		return s.record(ctx, run, number, recorded{outcome: outcomeSkipped, reason: domain.BankSkipLineTooLong})
	}
	line, err := s.prepare(raw, folder)
	if reason, isSkip := skipReason(err); isSkip {
		return s.record(ctx, run, number, recorded{outcome: outcomeSkipped, reason: reason})
	}
	if err != nil {
		return err
	}
	place, err := tree.place(line.slugs)
	if reason, isSkip := skipReason(err); isSkip {
		return s.record(ctx, run, number, recorded{outcome: outcomeSkipped, reason: reason})
	}
	digest, err := digestOf(line, place)
	if err != nil {
		return err
	}
	return s.write(ctx, func(repos repositories.Repositories, now time.Time) error {
		result, err := s.upsert(ctx, repos, run, line, place, digest, now)
		if reason, isSkip := skipReason(err); isSkip {
			result = recorded{outcome: outcomeSkipped, reason: reason}
		} else if err != nil {
			return err
		}
		return saveProgress(ctx, repos, run, number, result)
	})
}

func skipReason(err error) (domain.BankImportSkip, bool) {
	var refused skip
	if errors.As(err, &refused) {
		return refused.reason, true
	}
	return "", false
}

func (s *Service) record(ctx context.Context, run domain.BankImportRunID, number int64, result recorded) error {
	return s.write(ctx, func(repos repositories.Repositories, _ time.Time) error {
		return saveProgress(ctx, repos, run, number, result)
	})
}

func saveProgress(ctx context.Context, repos repositories.Repositories, run domain.BankImportRunID, number int64, result recorded) error {
	progress, err := repos.BankImport.LockRun(ctx, run)
	if err != nil {
		return err
	}
	progress.LinesDone = number
	progress.PicturesStaged += result.staged
	switch result.outcome {
	case outcomeImported:
		progress.Imported++
	case outcomeUpdated:
		progress.Updated++
	case outcomeUnchanged:
		progress.Unchanged++
	case outcomeSkipped:
		progress.Skipped++
		reasons, err := decodeReasons(progress.SkippedByReason)
		if err != nil {
			return err
		}
		reasons[result.reason]++
		if progress.SkippedByReason, err = json.Marshal(reasons); err != nil {
			return fmt.Errorf("encode the skips by reason: %w", err)
		}
	}
	return repos.BankImport.SaveRunProgress(ctx, progress)
}

func decodeReasons(encoded []byte) (map[domain.BankImportSkip]int64, error) {
	reasons := map[domain.BankImportSkip]int64{}
	if err := json.Unmarshal(encoded, &reasons); err != nil {
		return nil, fmt.Errorf("decode the skips by reason: %w", err)
	}
	return reasons, nil
}

func (s *Service) finishRun(ctx context.Context, run domain.BankImportRunID) (ImportResult, error) {
	result := ImportResult{Run: run}
	err := s.write(ctx, func(repos repositories.Repositories, now time.Time) error {
		progress, err := repos.BankImport.LockRun(ctx, run)
		if err != nil {
			return err
		}
		reasons, err := decodeReasons(progress.SkippedByReason)
		if err != nil {
			return err
		}
		result = ImportResult{
			Run: run, Imported: progress.Imported, Updated: progress.Updated, Unchanged: progress.Unchanged, Skipped: progress.Skipped,
			SkippedByReason: reasons, PicturesStaged: progress.PicturesStaged,
		}
		return repos.BankImport.FinishRun(ctx, run, now)
	})
	return result, err
}

type existingTask struct {
	row        repositories.BankImportTaskByKey
	pending    *repositories.BankImportUpdate
	byChecksum map[string]domain.AttachmentID
	staged     map[domain.AttachmentID]bool
}

func (s *Service) upsert(
	ctx context.Context, repos repositories.Repositories, run domain.BankImportRunID, line preparedLine, place domain.BankPlace, digest []byte,
	now time.Time,
) (recorded, error) {
	if err := repos.BankImport.LockStorageBound(ctx); err != nil {
		return recorded{}, err
	}
	tombstoned, err := repos.BankImport.Tombstoned(ctx, line.sourceKey)
	if err != nil {
		return recorded{}, err
	}
	if tombstoned {
		return recorded{}, skipped(domain.BankSkipTombstoned)
	}
	existing, found, err := lockExisting(ctx, repos, line.sourceKey)
	if err != nil {
		return recorded{}, err
	}
	if found && existing.row.State == domain.SharedTaskTakenDown {
		return recorded{}, skipped(domain.BankSkipTakenDown)
	}
	if err := checkLockedPlace(ctx, repos, place); err != nil {
		return recorded{}, err
	}
	if found {
		unchanged, err := sameContent(ctx, repos, existing, digest)
		if err != nil || unchanged {
			return recorded{outcome: outcomeUnchanged}, err
		}
	}
	images, fresh, err := s.assignPictures(line, existing)
	if err != nil {
		return recorded{}, err
	}
	blocks, err := json.Marshal(withFileIDs(line.blocks, images))
	if err != nil {
		return recorded{}, fmt.Errorf("encode a shared task's blocks: %w", err)
	}
	content := repositories.BankImportContent{SourceName: line.sourceName, Place: place, Blocks: blocks, Digest: digest}
	if !found {
		return s.create(ctx, repos, run, line.sourceKey, content, fresh, now)
	}
	return s.update(ctx, repos, run, existing, content, images, fresh, now)
}

func lockExisting(ctx context.Context, repos repositories.Repositories, key string) (existingTask, bool, error) {
	row, err := repos.BankImport.LockTaskByKey(ctx, key)
	if errors.Is(err, repositories.ErrNotFound) {
		return existingTask{byChecksum: map[string]domain.AttachmentID{}, staged: map[domain.AttachmentID]bool{}}, false, nil
	}
	if err != nil {
		return existingTask{}, false, err
	}
	existing := existingTask{row: row, byChecksum: map[string]domain.AttachmentID{}, staged: map[domain.AttachmentID]bool{}}
	pending, err := repos.BankImport.LockUpdate(ctx, row.ID)
	switch {
	case err == nil:
		existing.pending = &pending
	case !errors.Is(err, repositories.ErrNotFound):
		return existingTask{}, false, err
	}
	bound, err := repos.BankImport.BoundPictures(ctx, row.ID)
	if err != nil {
		return existingTask{}, false, err
	}
	for _, picture := range bound {
		existing.byChecksum[string(picture.Sha256)] = picture.ID
	}
	staged, err := repos.BankImport.StagedPictures(ctx, row.ID)
	if err != nil {
		return existingTask{}, false, err
	}
	for _, picture := range staged {
		existing.byChecksum[string(picture.SHA256)] = picture.ID
		existing.staged[picture.ID] = true
	}
	return existing, true, nil
}

func checkLockedPlace(ctx context.Context, repos repositories.Repositories, place domain.BankPlace) error {
	rows, err := repos.BankImport.LockNodes(ctx, place.Nodes())
	if err != nil {
		return err
	}
	lookup := domain.BankNodeLookup{}
	for _, row := range rows {
		lookup[row.ID] = domain.BankNode{ID: row.ID, Kind: row.Kind, Parent: row.ParentID, Exam: row.ExamID, Retired: row.RetiredAt != nil, Position: row.Position}
	}
	for _, id := range place.Nodes() {
		node, found := lookup[id]
		if !found {
			return skipped(domain.BankSkipUnknownNode)
		}
		if node.Retired {
			return skipped(domain.BankSkipRetiredNode)
		}
	}
	if len(lookup.Check(place)) > 0 {
		return skipped(domain.BankSkipPlace)
	}
	return nil
}

func sameContent(ctx context.Context, repos repositories.Repositories, existing existingTask, digest []byte) (bool, error) {
	current, blocks := existing.row.ImportDigest, existing.row.Blocks
	if existing.pending != nil {
		current, blocks = existing.pending.Content.Digest, existing.pending.Content.Blocks
	}
	if !bytes.Equal(current, digest) {
		return false, nil
	}
	images, err := attachmentIDsOf(blocks)
	if err != nil || len(images) == 0 {
		return err == nil, err
	}
	states, err := repos.BankImport.PictureStates(ctx, existing.row.ID, images)
	if err != nil {
		return false, err
	}
	for _, image := range images {
		if states[image] == domain.BankPictureFailed {
			return false, nil
		}
	}
	return true, nil
}

type freshPicture struct {
	id      domain.AttachmentID
	picture linePicture
}

func (s *Service) assignPictures(line preparedLine, existing existingTask) (map[string]string, []freshPicture, error) {
	images := make(map[string]string, len(line.pictures))
	var fresh []freshPicture
	for _, picture := range line.pictures {
		if id, known := existing.byChecksum[string(picture.inspected.SHA256)]; known {
			images[picture.temporary] = id.String()
			continue
		}
		id, err := core.NewID[domain.AttachmentID](s.deps.Random)
		if err != nil {
			return nil, nil, err
		}
		images[picture.temporary] = id.String()
		fresh = append(fresh, freshPicture{id: id, picture: picture})
	}
	return images, fresh, nil
}

func (s *Service) requireRoom(ctx context.Context, repos repositories.Repositories, fresh []freshPicture) error {
	var added int64
	for _, picture := range fresh {
		added += int64(len(picture.picture.inspected.Bytes))
	}
	if added == 0 {
		return nil
	}
	stored, err := repos.BankImport.StoredBytes(ctx)
	if err != nil {
		return err
	}
	if stored+added > s.deps.StorageBytes {
		return ErrStorageBound
	}
	return nil
}

func (s *Service) create(
	ctx context.Context, repos repositories.Repositories, run domain.BankImportRunID, key string, content repositories.BankImportContent,
	fresh []freshPicture, now time.Time,
) (recorded, error) {
	if err := s.requireRoom(ctx, repos, fresh); err != nil {
		return recorded{}, err
	}
	id, err := core.NewID[domain.SharedTaskID](s.deps.Random)
	if err != nil {
		return recorded{}, err
	}
	if err := repos.BankImport.CreateTask(ctx, repositories.NewImportedSharedTask{ID: id, SourceKey: key, Content: content, Now: now}); err != nil {
		return recorded{}, err
	}
	if err := stage(ctx, repos, run, id, fresh, now); err != nil {
		return recorded{}, err
	}
	return recorded{outcome: outcomeImported, staged: int64(len(fresh))}, nil
}

func (s *Service) update(
	ctx context.Context, repos repositories.Repositories, run domain.BankImportRunID, existing existingTask, content repositories.BankImportContent,
	images map[string]string, fresh []freshPicture, now time.Time,
) (recorded, error) {
	task := existing.row.ID
	var kept []domain.AttachmentID
	for _, text := range images {
		id, valid := domain.ParseUUID[domain.AttachmentID](text)
		if valid && existing.staged[id] {
			kept = append(kept, id)
		}
	}
	if _, err := repos.BankImport.FailStagedPicturesOutside(ctx, task, kept, now); err != nil {
		return recorded{}, err
	}
	if err := s.requireRoom(ctx, repos, fresh); err != nil {
		return recorded{}, err
	}
	deferred := existing.row.State == domain.SharedTaskListed && (len(fresh) > 0 || len(kept) > 0)
	if deferred {
		if err := repos.BankImport.SaveUpdate(ctx, repositories.BankImportUpdate{Task: task, Run: run, Content: content}, now); err != nil {
			return recorded{}, err
		}
	} else {
		if existing.row.State == domain.SharedTaskListed {
			if err := requireMovedFiles(ctx, repos, task, content.Blocks); err != nil {
				return recorded{}, err
			}
		}
		if err := s.apply(ctx, repos, task, content, now); err != nil {
			return recorded{}, err
		}
	}
	if err := stage(ctx, repos, run, task, fresh, now); err != nil {
		return recorded{}, err
	}
	return recorded{outcome: outcomeUpdated, staged: int64(len(fresh))}, nil
}

func (s *Service) apply(ctx context.Context, repos repositories.Repositories, task domain.SharedTaskID, content repositories.BankImportContent, now time.Time) error {
	if err := repos.BankImport.UpdateTask(ctx, task, content, now); err != nil {
		return err
	}
	if _, err := repos.BankImport.DeleteUpdate(ctx, task); err != nil {
		return err
	}
	images, err := attachmentIDsOf(content.Blocks)
	if err != nil {
		return err
	}
	return s.pruneReferences(ctx, repos, task, images, now)
}

func (s *Service) pruneReferences(ctx context.Context, repos repositories.Repositories, task domain.SharedTaskID, images []domain.AttachmentID, now time.Time) error {
	references, err := repos.BankImport.TaskReferences(ctx, task)
	if err != nil {
		return err
	}
	var dropped []domain.AttachmentID
	for _, reference := range references {
		if !slices.Contains(images, reference) {
			dropped = append(dropped, reference)
		}
	}
	removed, err := repos.BankImport.RemoveTaskReferences(ctx, task, dropped)
	if err != nil {
		return err
	}
	return library.ReleaseReferences(ctx, repos, s.deps.Random, s.deps.Logger, domain.ReferenceSharedTask, removed, now)
}

func stage(ctx context.Context, repos repositories.Repositories, run domain.BankImportRunID, task domain.SharedTaskID, fresh []freshPicture, now time.Time) error {
	for _, picture := range fresh {
		inspected := picture.picture.inspected
		err := repos.BankImport.StagePicture(ctx, repositories.NewStagedBankPicture{
			ID: picture.id, Run: run, Task: task, Position: picture.picture.position, Bytes: inspected.Bytes, MediaType: inspected.MediaType,
			SHA256: inspected.SHA256, Width: inspected.Width, Height: inspected.Height, Now: now,
		})
		if err != nil {
			return err
		}
	}
	return nil
}
