package bank

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/library"
)

type DrawLine struct {
	Exam    domain.BankNodeID
	Subject domain.BankNodeID
	Line    int32
}

type DrawRow struct {
	Topic *domain.BankNodeID
	Line  *DrawLine
	Count int
}

type BuildRequest struct {
	Mode     domain.BankBuildMode
	EntryIDs []domain.BankBasketEntryID
	Rows     []DrawRow
	Exam     domain.BankNodeID
	Subject  domain.BankNodeID
	Key      *string
}

type Build struct {
	Template library.Template
	Dropped  int
}

type buildRefusal struct {
	reason domain.BankBuildRefusal
	err    error
}

func (r *buildRefusal) Error() string {
	return r.err.Error()
}

func (r *buildRefusal) Unwrap() error {
	return r.err
}

func refused(reason domain.BankBuildRefusal, err error) error {
	return &buildRefusal{reason: reason, err: err}
}

type drawSpec struct {
	path  string
	count int
	read  func(ctx context.Context, repos repositories.Repositories) ([]domain.BankDrawCandidate, error)
}

func (s *Service) BuildVariant(ctx context.Context, actor domain.TutorActor, request BuildRequest) (Build, error) {
	tutor := actor.UserID
	if err := validBuild(request); err != nil {
		return Build{}, err
	}
	if request.Key != nil {
		replayed, found, err := s.deps.Library.ReplayCreatedTemplate(ctx, s.deps.Store.Repositories(), tutor, *request.Key)
		if err != nil || found {
			return Build{Template: replayed}, err
		}
	}
	var build Build
	err := s.write(ctx, actor, func(repos repositories.Repositories, now time.Time) error {
		if request.Key != nil {
			replayed, found, err := s.deps.Library.ReplayCreatedTemplate(ctx, repos, tutor, *request.Key)
			if err != nil || found {
				build = Build{Template: replayed}
				return err
			}
		}
		picks, dropped, err := s.buildPicks(ctx, repos, tutor, request)
		if err != nil {
			return err
		}
		template, err := s.createBuilt(ctx, repos, tutor, request, picks, now)
		if err != nil {
			return err
		}
		build = Build{Template: template, Dropped: dropped}
		return nil
	})
	var refusal *buildRefusal
	if errors.As(err, &refusal) {
		s.deps.Logger.LogAttrs(ctx, slog.LevelDebug, "bank.build_refused", tutorAttribute(tutor), slog.String("reason", string(refusal.reason)))
	}
	s.logQuota(ctx, tutor, err)
	return build, err
}

func validBuild(request BuildRequest) error {
	switch request.Mode {
	case domain.BankBuildBasket:
		if duplicated(request.EntryIDs) {
			return validationOf([]domain.FieldIssue{{Path: "body.entry_ids", Code: domain.FieldInvalid}})
		}
	case domain.BankBuildDraw:
		if len(request.Rows) == 0 {
			return validationOf([]domain.FieldIssue{{Path: "body.rows", Code: domain.FieldRequired}})
		}
		if len(request.Rows) > domain.BankDrawRowsMax {
			return validationOf([]domain.FieldIssue{{Path: "body.rows", Code: domain.FieldTooMany}})
		}
		for index, row := range request.Rows {
			if (row.Topic == nil) == (row.Line == nil) {
				return validationOf([]domain.FieldIssue{{Path: fmt.Sprintf("body.rows[%d]", index), Code: domain.FieldInvalid}})
			}
			if row.Count < 1 || row.Count > domain.BankDrawCountMax {
				return validationOf([]domain.FieldIssue{{Path: fmt.Sprintf("body.rows[%d].count", index), Code: domain.FieldInvalid}})
			}
		}
	case domain.BankBuildFull:
	default:
		return validationOf([]domain.FieldIssue{{Path: "body.mode", Code: domain.FieldInvalid}})
	}
	return nil
}

func (s *Service) buildPicks(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, request BuildRequest) ([]Pick, int, error) {
	switch request.Mode {
	case domain.BankBuildBasket:
		return s.basketPicks(ctx, repos, tutor, request.EntryIDs)
	case domain.BankBuildDraw:
		specs, err := s.drawSpecs(ctx, repos, tutor, request.Rows)
		if err != nil {
			return nil, 0, err
		}
		picks, err := s.draw(ctx, repos, specs)
		return picks, 0, err
	case domain.BankBuildFull:
		specs, err := s.fullSpecs(ctx, repos, tutor, request.Exam, request.Subject)
		if err != nil {
			return nil, 0, err
		}
		picks, err := s.draw(ctx, repos, specs)
		return picks, 0, err
	default:
		return nil, 0, validationOf([]domain.FieldIssue{{Path: "body.mode", Code: domain.FieldInvalid}})
	}
}

func (s *Service) basketPicks(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, seen []domain.BankBasketEntryID,
) ([]Pick, int, error) {
	dropped, err := repos.Bank.DeleteDroppedBasketEntries(ctx, tutor)
	if err != nil {
		return nil, 0, err
	}
	rows, err := repos.Bank.BasketEntries(ctx, tutor)
	if err != nil {
		return nil, 0, err
	}
	if !sameEntries(rows, withoutDropped(seen, dropped)) {
		return nil, 0, refused(domain.BankBuildChanged, library.ErrConflict)
	}
	if len(rows) == 0 {
		return nil, 0, validationOf([]domain.FieldIssue{{Path: "body.entry_ids", Code: domain.FieldRequired}})
	}
	picks := make([]Pick, 0, len(rows))
	for _, row := range rows {
		if row.SharedTaskID != nil {
			picks = append(picks, Pick{Bank: domain.BankShared, Task: domain.EntityID(*row.SharedTaskID)})
			continue
		}
		if row.BankTaskID != nil {
			picks = append(picks, Pick{Bank: domain.BankOwn, Task: domain.EntityID(*row.BankTaskID)})
		}
	}
	return picks, len(dropped), nil
}

func requireNodes(ctx context.Context, repos repositories.Repositories, wanted map[domain.BankNodeID]domain.BankNodeKind) error {
	ids := make([]domain.BankNodeID, 0, len(wanted))
	for id := range wanted {
		ids = append(ids, id)
	}
	rows, err := repos.Bank.NodesByID(ctx, ids)
	if err != nil {
		return err
	}
	lookup := lookupOf(rows)
	for id, kind := range wanted {
		if node, found := lookup[id]; !found || node.Kind != kind {
			return library.ErrNotFound
		}
	}
	return nil
}

func (s *Service) drawSpecs(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, rows []DrawRow) ([]drawSpec, error) {
	specs := make([]drawSpec, 0, len(rows))
	for index, row := range rows {
		path := fmt.Sprintf("body.rows[%d].count", index)
		if row.Topic != nil {
			topic := *row.Topic
			if err := requireNodes(ctx, repos, map[domain.BankNodeID]domain.BankNodeKind{topic: domain.BankNodeTopic}); err != nil {
				return nil, err
			}
			specs = append(specs, drawSpec{path: path, count: row.Count, read: func(ctx context.Context, repos repositories.Repositories) ([]domain.BankDrawCandidate, error) {
				return repos.Bank.DrawCandidatesOfTopic(ctx, tutor, topic, domain.BankDrawCandidates)
			}})
			continue
		}
		line := *row.Line
		if err := requireNodes(ctx, repos, map[domain.BankNodeID]domain.BankNodeKind{line.Exam: domain.BankNodeExam, line.Subject: domain.BankNodeSubject}); err != nil {
			return nil, err
		}
		specs = append(specs, lineSpec(tutor, path, line, row.Count))
	}
	return specs, nil
}

func lineSpec(tutor domain.UserID, path string, line DrawLine, count int) drawSpec {
	return drawSpec{path: path, count: count, read: func(ctx context.Context, repos repositories.Repositories) ([]domain.BankDrawCandidate, error) {
		return repos.Bank.DrawCandidatesOfLine(ctx, tutor, repositories.BankDrawLine{Exam: line.Exam, Subject: line.Subject, Line: line.Line},
			domain.BankDrawCandidates)
	}}
}

func (s *Service) fullSpecs(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, exam domain.BankNodeID, subject domain.BankNodeID,
) ([]drawSpec, error) {
	if err := requireNodes(ctx, repos, map[domain.BankNodeID]domain.BankNodeKind{exam: domain.BankNodeExam, subject: domain.BankNodeSubject}); err != nil {
		return nil, err
	}
	lines, err := repos.Bank.ExamStructureDraws(ctx, exam, subject)
	if err != nil {
		return nil, err
	}
	if len(lines) == 0 {
		return nil, library.ErrNotFound
	}
	specs := make([]drawSpec, 0, len(lines))
	for index, line := range lines {
		specs = append(specs, lineSpec(tutor, fmt.Sprintf("body.lines[%d].count", index), DrawLine{Exam: exam, Subject: subject, Line: line.Line},
			int(line.Count)))
	}
	return specs, nil
}

func (s *Service) draw(ctx context.Context, repos repositories.Repositories, specs []drawSpec) ([]Pick, error) {
	chosen := map[domain.EntityID]bool{}
	var picks []Pick
	for _, spec := range specs {
		candidates, err := spec.read(ctx, repos)
		if err != nil {
			return nil, err
		}
		available := slices.DeleteFunc(candidates, func(candidate domain.BankDrawCandidate) bool { return chosen[candidate.ID] })
		if len(available) < spec.count {
			return nil, validationOf([]domain.FieldIssue{{Path: spec.path, Code: domain.FieldTooMany}})
		}
		shuffled, err := domain.ShuffleBankDraw(s.deps.Random, available)
		if err != nil {
			return nil, err
		}
		for _, candidate := range shuffled[:spec.count] {
			chosen[candidate.ID] = true
			picks = append(picks, Pick{Bank: candidate.Bank, Task: candidate.ID})
		}
	}
	return picks, nil
}

func (s *Service) createBuilt(
	ctx context.Context, repos repositories.Repositories, tutor domain.UserID, request BuildRequest, picks []Pick, now time.Time,
) (library.Template, error) {
	if len(picks) > domain.TemplateMaxBlocks {
		return library.Template{}, refused(domain.BankBuildTooManyBlocks, tooMany())
	}
	var picked, held []domain.SharedTaskID
	owned := map[domain.BankTaskID]ownSource{}
	for _, pick := range picks {
		if pick.Bank == domain.BankShared {
			picked = append(picked, domain.SharedTaskID(pick.Task))
			continue
		}
		task := domain.BankTaskID(pick.Task)
		source, err := s.ownSourceOf(ctx, repos, tutor, task)
		if err != nil {
			return library.Template{}, err
		}
		owned[task] = source
		held = append(held, liveLinkedTasks(source.links)...)
	}
	shared, err := lockSharedSources(ctx, repos, picked, held)
	if err != nil {
		return library.Template{}, err
	}
	if err := refuseLegallyTakenDown(ctx, repos, held); err != nil {
		return library.Template{}, err
	}
	var copied copiedBlocks
	for _, pick := range picks {
		if pick.Bank == domain.BankShared {
			task := domain.SharedTaskID(pick.Task)
			blocks, err := storedBlocks(shared.content[task].Blocks)
			if err != nil {
				return library.Template{}, err
			}
			if err := s.copyShared(&copied, task, blocks); err != nil {
				return library.Template{}, err
			}
			continue
		}
		if err := s.copyOwn(&copied, owned[domain.BankTaskID(pick.Task)]); err != nil {
			return library.Template{}, err
		}
	}
	if len(copied.blocks) > domain.TemplateMaxBlocks {
		return library.Template{}, refused(domain.BankBuildTooManyBlocks, tooMany())
	}
	title, err := s.variantTitle(ctx, repos, tutor, now)
	if err != nil {
		return library.Template{}, err
	}
	prepared, err := library.PrepareContent(title, copied.blocks)
	if err != nil {
		return library.Template{}, err
	}
	if prepared.Content.BlocksBytes > domain.BankCopyMaxBlockBytes {
		return library.Template{}, refused(domain.BankBuildTooLarge, tooMany())
	}
	id, err := core.NewID[domain.TemplateID](s.deps.Random)
	if err != nil {
		return library.Template{}, err
	}
	if err := s.deps.Library.RefuseBeyondTemplateCaps(ctx, repos, tutor); err != nil {
		return library.Template{}, refused(domain.BankBuildBudget, err)
	}
	if err := s.deps.Library.RefuseBeyondTemplateBudget(ctx, repos, tutor, id, prepared.Content.BlocksBytes); err != nil {
		return library.Template{}, refused(domain.BankBuildBudget, err)
	}
	added, err := s.copiedReferences(ctx, repos, tutor, copied, nil)
	if err != nil {
		return library.Template{}, err
	}
	if err := repos.Library.CreateTemplate(ctx, repositories.NewTemplate{
		ID: id, Tutor: tutor, CreateKey: request.Key, Content: prepared.Content, Now: now,
	}); err != nil {
		return library.Template{}, err
	}
	links, err := newLinksOf(copied.links)
	if err != nil {
		return library.Template{}, err
	}
	if err := repos.Bank.CreateLinks(ctx, library.TemplateLinkItem(id), tutor, links, now); err != nil {
		return library.Template{}, err
	}
	if err := repos.Library.AddTemplateReferences(ctx, id, added, now); err != nil {
		return library.Template{}, err
	}
	template, err := s.deps.Library.TemplateRead(ctx, repos, tutor, id, now)
	if err != nil {
		return library.Template{}, err
	}
	repos.AfterCommit(ctx, func(ctx context.Context) {
		s.deps.Library.LogTemplateCreated(ctx, tutor, id)
		s.logCopied(ctx, tutor, slog.String("template_id", id.String()), sourceOfPicks(picks), domain.BankCopyTargetBasketBuild, len(picks),
			len(copied.blocks), len(copied.links))
		s.deps.Logger.LogAttrs(ctx, slog.LevelInfo, "bank.basket_built", tutorAttribute(tutor), slog.String("mode", string(request.Mode)),
			slog.Int("task_count", len(picks)), slog.String("template_id", id.String()))
		s.deps.Library.LogTemplateReferencesAdded(ctx, added)
	})
	return template, nil
}

func (s *Service) variantTitle(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, now time.Time) (string, error) {
	user, err := repos.Users.ByID(ctx, tutor)
	if err != nil {
		return "", err
	}
	zone, err := time.LoadLocation(user.Timezone)
	if err != nil {
		return "", fmt.Errorf("load the tutor's timezone: %w", err)
	}
	return core.VariantTitle(user.Language, now, zone), nil
}
