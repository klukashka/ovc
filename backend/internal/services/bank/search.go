package bank

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"log/slog"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/library"
)

const (
	fieldSearchQuery  = "body.q"
	fieldSearchCursor = "body.cursor"
	fieldSearchPart   = "body.part"
	fieldSearchLine   = "body.line"
	cursorShared      = byte(1)
	cursorOwn         = byte(2)
	cursorIDBytes     = 16
	cursorHeaderBytes = 1 + sha256.Size
)

var (
	ErrSearchBusy     = errors.New("every bank search slot is taken")
	ErrSearchTimedOut = errors.New("the bank search ran out of time")
)

type SearchFilters struct {
	Collection, First *string
	Subject           *domain.BankNodeID
	Exam              *domain.BankNodeID
	Section           *domain.BankNodeID
	Topic             *domain.BankNodeID
	Part              *int32
	Line              *int32
	BlockType         *domain.BlockType
	Folder            *domain.FolderID
}

type SearchRequest struct {
	Filters SearchFilters
	Query   *string
	Cursor  *string
}

type Bookmark struct {
	ID      domain.BankTaskID
	Version int64
}

type SharedTask struct {
	Bookmark   *Bookmark
	ID         domain.SharedTaskID
	SourceName string
	Subject    Node
	Section    Node
	Topic      Node
	Exam       *Node
	Part       *int32
	Line       *int32
	Blocks     []library.StudentBlock
}

type SharedPage struct {
	Items      []SharedTask
	NextCursor *string
	Total      int64
}

type OwnPage struct {
	Items      []Task
	NextCursor *string
	Total      int64
}

type preparedSearch struct {
	bank    domain.BankKind
	filters repositories.BankSearchFilters
	folder  *domain.FolderID
	nodes   []requiredNode
	digest  [sha256.Size]byte
	keyset  []byte
}

type requiredNode struct {
	id   domain.BankNodeID
	kind domain.BankNodeKind
}

func validQuery(query string) (string, *domain.FieldIssue) {
	trimmed := strings.TrimSpace(query)
	length := utf8.RuneCountInString(trimmed)
	switch {
	case length == 0:
		return "", &domain.FieldIssue{Path: fieldSearchQuery, Code: domain.FieldRequired}
	case length > domain.BankSearchMaxQuery:
		return "", &domain.FieldIssue{Path: fieldSearchQuery, Code: domain.FieldTooLong}
	}
	for _, character := range trimmed {
		if unicode.IsControl(character) {
			return "", &domain.FieldIssue{Path: fieldSearchQuery, Code: domain.FieldInvalid}
		}
	}
	return trimmed, nil
}

func prepareSearch(bank domain.BankKind, request SearchRequest) (preparedSearch, error) {
	filters := request.Filters
	prepared := preparedSearch{
		bank: bank, folder: filters.Folder,
		filters: repositories.BankSearchFilters{
			Subject: filters.Subject, Exam: filters.Exam, Section: filters.Section, Topic: filters.Topic, Part: filters.Part, Line: filters.Line,
			BlockType: filters.BlockType, Collection: filters.Collection, First: filters.First,
		},
	}
	var issues []domain.FieldIssue
	if request.Query != nil {
		trimmed, invalid := validQuery(*request.Query)
		if invalid != nil {
			issues = append(issues, *invalid)
		} else {
			prepared.filters.Query = &trimmed
		}
	}
	if filters.Part != nil && (filters.Exam == nil || *filters.Part < 1 || *filters.Part > domain.BankTaskPartMax) {
		issues = append(issues, domain.FieldIssue{Path: fieldSearchPart, Code: domain.FieldInvalid})
	}
	if filters.Line != nil && (filters.Exam == nil || *filters.Line < 1 || *filters.Line > domain.BankTaskLineMax) {
		issues = append(issues, domain.FieldIssue{Path: fieldSearchLine, Code: domain.FieldInvalid})
	}
	prepared.digest = searchDigest(bank, prepared.filters, filters.Folder)
	if request.Cursor != nil {
		keyset, valid := decodeCursor(*request.Cursor, bank, prepared.digest, filters.First != nil)
		if !valid {
			issues = append(issues, domain.FieldIssue{Path: fieldSearchCursor, Code: domain.FieldInvalid})
		}
		prepared.keyset = keyset
	}
	if len(issues) > 0 {
		return preparedSearch{}, validationOf(issues)
	}
	for _, node := range []struct {
		id   *domain.BankNodeID
		kind domain.BankNodeKind
	}{
		{filters.Subject, domain.BankNodeSubject}, {filters.Exam, domain.BankNodeExam}, {filters.Section, domain.BankNodeSection},
		{filters.Topic, domain.BankNodeTopic},
	} {
		if node.id != nil {
			prepared.nodes = append(prepared.nodes, requiredNode{id: *node.id, kind: node.kind})
		}
	}
	return prepared, nil
}

func appendField(digest []byte, present bool, value []byte) []byte {
	if !present {
		return append(digest, '-', ';')
	}
	digest = strconv.AppendInt(digest, int64(len(value)), 10)
	digest = append(digest, ':')
	digest = append(digest, value...)
	return append(digest, ';')
}

func nodeField(digest []byte, node *domain.BankNodeID) []byte {
	if node == nil {
		return appendField(digest, false, nil)
	}
	return appendField(digest, true, []byte(node.String()))
}

func numberField(digest []byte, number *int32) []byte {
	if number == nil {
		return appendField(digest, false, nil)
	}
	return appendField(digest, true, strconv.AppendInt(nil, int64(*number), 10))
}

func searchDigest(bank domain.BankKind, filters repositories.BankSearchFilters, folder *domain.FolderID) [sha256.Size]byte {
	digest := appendField(nil, true, []byte(bank))
	digest = nodeField(digest, filters.Subject)
	digest = nodeField(digest, filters.Exam)
	digest = nodeField(digest, filters.Section)
	digest = nodeField(digest, filters.Topic)
	digest = numberField(digest, filters.Part)
	digest = numberField(digest, filters.Line)
	if filters.BlockType != nil {
		digest = appendField(digest, true, []byte(*filters.BlockType))
	} else {
		digest = appendField(digest, false, nil)
	}
	if filters.Query != nil {
		digest = appendField(digest, true, []byte(*filters.Query))
	} else {
		digest = appendField(digest, false, nil)
	}
	if folder != nil {
		digest = appendField(digest, true, []byte(folder.String()))
	} else {
		digest = appendField(digest, false, nil)
	}
	if filters.Collection != nil {
		digest = appendField(digest, true, []byte("collection:"+*filters.Collection))
	}
	if filters.First != nil {
		digest = appendField(digest, true, []byte("first:"+*filters.First))
	}
	return sha256.Sum256(digest)
}

func cursorCode(bank domain.BankKind) byte {
	if bank == domain.BankShared {
		return cursorShared
	}
	return cursorOwn
}

func encodeCursor(bank domain.BankKind, digest [sha256.Size]byte, id [cursorIDBytes]byte, position []byte) string {
	payload := make([]byte, 0, cursorHeaderBytes+cursorIDBytes+len(position))
	payload = append(payload, cursorCode(bank))
	payload = append(payload, digest[:]...)
	payload = append(payload, id[:]...)
	payload = append(payload, position...)
	return base64.RawURLEncoding.EncodeToString(payload)
}

func decodeCursor(cursor string, bank domain.BankKind, digest [sha256.Size]byte, ranked bool) ([]byte, bool) {
	payload, err := base64.RawURLEncoding.DecodeString(cursor)
	if err != nil || len(payload) <= cursorHeaderBytes+cursorIDBytes {
		return nil, false
	}
	if payload[0] != cursorCode(bank) || !bytes.Equal(payload[1:cursorHeaderBytes], digest[:]) {
		return nil, false
	}
	keyset := payload[cursorHeaderBytes:]
	if bank == domain.BankShared {
		position := keyset[cursorIDBytes:]
		if ranked {
			if position[0] < '0' || position[0] > '2' {
				return nil, false
			}
			position = position[1:]
		}
		if _, err := strconv.ParseInt(string(position), 10, 64); err != nil {
			return nil, false
		}
		return keyset, true
	}
	return keyset, validOwnTitle(keyset[cursorIDBytes:])
}

func validOwnTitle(title []byte) bool {
	return len(title) > 0 && len(title) <= domain.LibraryTitleNormalisedBytes && utf8.Valid(title) && bytes.IndexByte(title, 0) < 0
}

func (p preparedSearch) sharedAfter() (*repositories.SharedSearchAfter, error) {
	if p.keyset == nil {
		return nil, nil
	}
	position := p.keyset[cursorIDBytes:]
	var priority int32
	if p.filters.First != nil {
		priority = int32(position[0] - '0')
		position = position[1:]
	}
	order, err := strconv.ParseInt(string(position), 10, 64)
	if err != nil {
		return nil, validationOf([]domain.FieldIssue{{Path: fieldSearchCursor, Code: domain.FieldInvalid}})
	}
	return &repositories.SharedSearchAfter{Priority: priority, Order: order, ID: domain.SharedTaskID(p.keyset[:cursorIDBytes])}, nil
}

func (p preparedSearch) ownAfter() *repositories.OwnSearchAfter {
	if p.keyset == nil {
		return nil
	}
	return &repositories.OwnSearchAfter{Title: string(p.keyset[cursorIDBytes:]), ID: domain.BankTaskID(p.keyset[:cursorIDBytes])}
}

func (s *Service) SearchShared(ctx context.Context, viewer domain.UserID, request SearchRequest) (SharedPage, error) {
	prepared, err := prepareSearch(domain.BankShared, request)
	if err != nil {
		return SharedPage{}, err
	}
	after, err := prepared.sharedAfter()
	if err != nil {
		return SharedPage{}, err
	}
	var page SharedPage
	err = s.bounded(ctx, viewer, prepared, func(repos repositories.Repositories, now time.Time) (int, bool, error) {
		rows, err := repos.Bank.SearchShared(ctx, prepared.filters, after, domain.BankSearchPage+1)
		if err != nil {
			return 0, false, err
		}
		page.Total, err = repos.Bank.CountShared(ctx, prepared.filters)
		if err != nil {
			return 0, false, err
		}
		if len(rows) > domain.BankSearchPage {
			rows = rows[:domain.BankSearchPage]
			last := rows[len(rows)-1]
			var position []byte
			if prepared.filters.First != nil {
				position = strconv.AppendInt(position, int64(last.CollectionPriority), 10)
			}
			next := encodeCursor(domain.BankShared, prepared.digest, last.ID, strconv.AppendInt(position, last.SourceOrder, 10))
			page.NextCursor = &next
		}
		shared := make([]sharedRow, 0, len(rows))
		for _, row := range rows {
			shared = append(shared, sharedRow{
				id: row.ID, sourceName: row.SourceName, blocks: row.Blocks,
				place: domain.BankPlace{Subject: row.SubjectID, Section: row.SectionID, Topic: row.TopicID, Exam: row.ExamID, Part: row.Part, Line: row.Line},
			})
		}
		page.Items, err = s.sharedTasksOf(ctx, repos, viewer, shared, now)
		return len(page.Items), page.NextCursor != nil, err
	})
	return page, err
}

func (s *Service) SearchOwn(ctx context.Context, viewer domain.UserID, request SearchRequest) (OwnPage, error) {
	prepared, err := prepareSearch(domain.BankOwn, request)
	if err != nil {
		return OwnPage{}, err
	}
	after := prepared.ownAfter()
	var page OwnPage
	err = s.bounded(ctx, viewer, prepared, func(repos repositories.Repositories, now time.Time) (int, bool, error) {
		rows, err := repos.Bank.SearchOwn(ctx, viewer, prepared.folder, prepared.filters, after, domain.BankSearchPage+1)
		if err != nil {
			return 0, false, err
		}
		page.Total, err = repos.Bank.CountOwn(ctx, viewer, prepared.folder, prepared.filters)
		if err != nil {
			return 0, false, err
		}
		if len(rows) > domain.BankSearchPage {
			rows = rows[:domain.BankSearchPage]
			last := rows[len(rows)-1]
			next := encodeCursor(domain.BankOwn, prepared.digest, last.ID, []byte(last.NormalisedTitle))
			page.NextCursor = &next
		}
		page.Items, err = s.ownTasksOf(ctx, repos, viewer, rows, now)
		return len(page.Items), page.NextCursor != nil, err
	})
	return page, err
}

type searchWork func(repos repositories.Repositories, now time.Time) (int, bool, error)

func (s *Service) bounded(ctx context.Context, viewer domain.UserID, prepared preparedSearch, work searchWork) error {
	if err := s.requireLexemes(ctx, prepared); err != nil {
		return err
	}
	now, err := s.deps.Clock.Instant(ctx)
	if err != nil {
		return err
	}
	release, retryAfter, allowed := s.searches.take(viewer, now)
	if !allowed {
		return s.rateLimited(ctx, viewer, domain.BankLimitSearches, retryAfter)
	}
	if err := s.requireScope(ctx, viewer, prepared); err != nil {
		release()
		return err
	}
	freeSlot, err := s.takeSearchSlot(ctx, viewer, prepared.bank)
	if err != nil {
		return err
	}
	defer freeSlot()
	started := s.deps.Monotonic()
	var count int
	var more bool
	err = s.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		if err := repos.Bank.LimitStatements(ctx, s.deps.Search.StatementTimeout); err != nil {
			return err
		}
		var err error
		count, more, err = work(repos, now)
		return err
	})
	switch {
	case repositories.IsStatementTimeout(ctx, err):
		s.deps.Logger.LogAttrs(ctx, slog.LevelWarn, "bank.search_timed_out", tutorAttribute(viewer), bankAttribute(prepared.bank))
		return ErrSearchTimedOut
	case err != nil:
		return err
	}
	s.deps.Logger.LogAttrs(ctx, slog.LevelDebug, "bank.searched", tutorAttribute(viewer), bankAttribute(prepared.bank),
		slog.Int("result_count", count), slog.Bool("has_more", more), slog.Int64("duration_ms", s.deps.Monotonic().Sub(started).Milliseconds()))
	return nil
}

func (s *Service) requireLexemes(ctx context.Context, prepared preparedSearch) error {
	if prepared.filters.Query == nil {
		return nil
	}
	var nodes int32
	err := s.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		var err error
		nodes, err = repos.Bank.QueryNodes(ctx, *prepared.filters.Query)
		return err
	})
	if err != nil {
		return err
	}
	if nodes == 0 {
		return validationOf([]domain.FieldIssue{{Path: fieldSearchQuery, Code: domain.FieldRequired}})
	}
	return nil
}

func (s *Service) requireScope(ctx context.Context, viewer domain.UserID, prepared preparedSearch) error {
	if len(prepared.nodes) == 0 && prepared.folder == nil {
		return nil
	}
	return s.deps.Store.WithReadTx(ctx, func(repos repositories.Repositories) error {
		ids := make([]domain.BankNodeID, 0, len(prepared.nodes))
		for _, node := range prepared.nodes {
			ids = append(ids, node.id)
		}
		rows, err := repos.Bank.NodesByID(ctx, ids)
		if err != nil {
			return err
		}
		lookup := lookupOf(rows)
		for _, required := range prepared.nodes {
			node, found := lookup[required.id]
			if !found || node.Retired || node.Kind != required.kind {
				return library.ErrNotFound
			}
		}
		return s.deps.Library.RequireFolder(ctx, repos, viewer, prepared.folder)
	})
}

func (s *Service) takeSearchSlot(ctx context.Context, viewer domain.UserID, bank domain.BankKind) (func(), error) {
	free := func() { <-s.slots }
	select {
	case s.slots <- struct{}{}:
		return free, nil
	default:
	}
	expired := make(chan struct{})
	timer := s.deps.Scheduler.AfterFunc(s.deps.Search.QueueWait, func() { close(expired) })
	defer timer.Stop()
	select {
	case s.slots <- struct{}{}:
		return free, nil
	case <-expired:
		s.deps.Logger.LogAttrs(ctx, slog.LevelWarn, "bank.search_busy", tutorAttribute(viewer), bankAttribute(bank))
		return nil, ErrSearchBusy
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}
