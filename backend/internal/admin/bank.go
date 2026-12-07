package admin

import (
	"context"
	"errors"
	"log/slog"
	"strconv"
	"strings"
	"unicode"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/services/bankimport"
)

var bankSubcommands = []string{
	"bank import", "bank publish", "bank unpublish", "bank status", "bank nodes list", "bank nodes add", "bank nodes rename", "bank nodes retire",
	"bank structures set", "bank takedown", "bank restore",
}

func bankSubcommandOf(args []string) string {
	if len(args) < 2 || args[0] != "bank" {
		return "unknown"
	}
	name := args[0] + " " + args[1]
	if (args[1] == "nodes" || args[1] == "structures") && len(args) >= 3 {
		name += " " + args[2]
	}
	for _, known := range bankSubcommands {
		if name == known {
			return name
		}
	}
	return "unknown"
}

func Escape(text string) string {
	var escaped strings.Builder
	for _, character := range text {
		if escapedCharacter(character) {
			escaped.WriteString(`\u{` + strconv.FormatInt(int64(character), 16) + `}`)
			continue
		}
		escaped.WriteRune(character)
	}
	return escaped.String()
}

func escapedCharacter(character rune) bool {
	return character < 0x20 || (character >= 0x7f && character <= 0x9f) || character == '\\' || unicode.In(character, unicode.Cf, unicode.Zl, unicode.Zp)
}

func (c Command) bank(ctx context.Context, args []string) outcome {
	subcommand := bankSubcommandOf(args)
	var err error
	switch subcommand {
	case "bank import":
		err = c.bankImport(ctx, args[2:])
	case "bank publish":
		err = c.bankListing(ctx, subcommand, args[2:], c.Bank.Publish, domain.SharedTaskListed)
	case "bank unpublish":
		err = c.bankListing(ctx, subcommand, args[2:], c.Bank.Unpublish, domain.SharedTaskUnlisted)
	case "bank status":
		err = c.bankStatus(ctx, args[2:])
	case "bank nodes list":
		err = c.bankNodes(ctx, args[3:])
	case "bank nodes add":
		err = c.bankAddNode(ctx, args[3:])
	case "bank nodes rename":
		err = c.bankRenameNode(ctx, args[3:])
	case "bank nodes retire":
		err = c.bankRetireNode(ctx, args[3:])
	case "bank structures set":
		err = c.bankStructure(ctx, args[3:])
	case "bank takedown":
		err = c.bankTakedown(ctx, args[2:])
	case "bank restore":
		err = c.bankRestore(ctx, args[2:])
	default:
		err = errUsage
	}
	return outcome{subcommand: subcommand, err: err}
}

func (c Command) bankAudit(ctx context.Context, event string, attributes ...slog.Attr) {
	audited := append([]slog.Attr{slog.String("operator_uid", c.Operator.UID), slog.String("operator", c.Operator.Name)}, attributes...)
	c.Logger.LogAttrs(ctx, slog.LevelInfo, event, audited...)
}

func (c Command) bankImport(ctx context.Context, args []string) error {
	if len(args) < 1 || args[0] == "" || strings.HasPrefix(args[0], "-") {
		return errUsage
	}
	flags := c.flags("bank import")
	runText := flags.String("run", "", "")
	if err := flags.Parse(args[1:]); err != nil || flags.NArg() > 0 {
		return errUsage
	}
	request := bankimport.ImportRequest{File: args[0], Operator: c.Operator.Name}
	if *runText != "" {
		run, valid := domain.ParseUUID[domain.BankImportRunID](*runText)
		if !valid {
			return errUsage
		}
		request.Run = &run
	}
	result, err := c.Bank.Import(ctx, request)
	if result.Run != (domain.BankImportRunID{}) {
		c.write(c.Stdout, "run\t"+result.Run.String())
	}
	if err != nil {
		if result.Run != (domain.BankImportRunID{}) {
			c.bankAudit(ctx, "bank.import", slog.String("run_id", result.Run.String()), slog.String("outcome", outcomeName(err)))
		}
		return err
	}
	c.write(c.Stdout, "imported\t"+strconv.FormatInt(result.Imported, 10))
	c.write(c.Stdout, "updated\t"+strconv.FormatInt(result.Updated, 10))
	c.write(c.Stdout, "unchanged\t"+strconv.FormatInt(result.Unchanged, 10))
	c.write(c.Stdout, "skipped\t"+strconv.FormatInt(result.Skipped, 10))
	attributes := []slog.Attr{
		slog.String("run_id", result.Run.String()), slog.String("outcome", "ok"), slog.Int64("imported", result.Imported), slog.Int64("updated", result.Updated),
		slog.Int64("unchanged", result.Unchanged), slog.Int64("skipped", result.Skipped), slog.Int64("pictures_staged", result.PicturesStaged),
	}
	for _, reason := range domain.BankImportSkips {
		if count := result.SkippedByReason[reason]; count > 0 {
			c.write(c.Stdout, "skipped_"+string(reason)+"\t"+strconv.FormatInt(count, 10))
			attributes = append(attributes, slog.Int64("skipped_"+string(reason), count))
		}
	}
	c.write(c.Stdout, "pictures_staged\t"+strconv.FormatInt(result.PicturesStaged, 10))
	c.bankAudit(ctx, "bank.import", attributes...)
	return nil
}

func (c Command) bankListing(
	ctx context.Context, subcommand string, keys []string, change func(context.Context, []string) ([]string, error), state domain.SharedTaskState,
) error {
	if len(keys) == 0 || keys[0] == "" {
		return errUsage
	}
	changed, err := change(ctx, keys)
	if err != nil {
		return err
	}
	for _, key := range changed {
		c.write(c.Stdout, string(state)+"\t"+Escape(key))
	}
	c.bankAudit(ctx, strings.Replace(subcommand, " ", ".", 1), slog.Any("source_keys", changed), slog.Int("count", len(changed)))
	return nil
}

func (c Command) bankStatus(ctx context.Context, args []string) error {
	if len(args) > 0 {
		return errUsage
	}
	status, err := c.Bank.Status(ctx)
	if err != nil {
		return err
	}
	for _, line := range []struct {
		name  string
		value int64
	}{
		{"tasks_unlisted", status.Unlisted}, {"tasks_listed", status.Listed}, {"tasks_taken_down", status.TakenDown},
		{"pictures_staged", status.Staged}, {"pictures_moved", status.Moved}, {"pictures_failed", status.Failed},
		{"tombstones", status.Tombstones}, {"stored_bytes", status.StoredBytes}, {"storage_bytes", status.StorageBytes},
	} {
		c.write(c.Stdout, line.name+"\t"+strconv.FormatInt(line.value, 10))
	}
	return nil
}

func (c Command) bankNodes(ctx context.Context, args []string) error {
	if len(args) > 0 {
		return errUsage
	}
	nodes, err := c.Bank.Nodes(ctx)
	if err != nil {
		return err
	}
	for _, node := range nodes {
		state := "active"
		if node.Retired {
			state = "retired"
		}
		fields := []string{node.ID.String(), string(node.Kind), optionalNode(node.Parent), optionalNode(node.Exam), node.Slug, node.NameRu, node.NameEn, state}
		for index, field := range fields {
			fields[index] = Escape(field)
		}
		c.write(c.Stdout, strings.Join(fields, "\t"))
	}
	return nil
}

func optionalNode(id *domain.BankNodeID) string {
	if id == nil {
		return "-"
	}
	return id.String()
}

func parseNode(text string) (*domain.BankNodeID, bool) {
	if text == "" {
		return nil, true
	}
	id, valid := domain.ParseUUID[domain.BankNodeID](text)
	if !valid {
		return nil, false
	}
	return &id, true
}

func (c Command) bankAddNode(ctx context.Context, args []string) error {
	flags := c.flags("bank nodes add")
	kind := flags.String("kind", "", "")
	parentText := flags.String("parent", "", "")
	examText := flags.String("exam", "", "")
	slug := flags.String("slug", "", "")
	nameRu := flags.String("name-ru", "", "")
	nameEn := flags.String("name-en", "", "")
	if err := flags.Parse(args); err != nil || flags.NArg() > 0 {
		return errUsage
	}
	parent, parentValid := parseNode(*parentText)
	exam, examValid := parseNode(*examText)
	if !parentValid || !examValid || *kind == "" || *slug == "" {
		return errUsage
	}
	id, err := c.Bank.AddNode(ctx, bankimport.NewNode{
		Kind: domain.BankNodeKind(*kind), Parent: parent, Exam: exam, Slug: *slug, NameRu: *nameRu, NameEn: *nameEn,
	})
	if err != nil {
		return err
	}
	c.write(c.Stdout, "done "+id.String())
	c.bankAudit(ctx, "bank.nodes", slog.String("change", string(domain.BankNodeAdded)), slog.String("node_id", id.String()))
	return nil
}

func (c Command) bankRenameNode(ctx context.Context, args []string) error {
	if len(args) < 1 {
		return errUsage
	}
	id, valid := domain.ParseUUID[domain.BankNodeID](args[0])
	flags := c.flags("bank nodes rename")
	nameRu := flags.String("name-ru", "", "")
	nameEn := flags.String("name-en", "", "")
	if err := flags.Parse(args[1:]); err != nil || flags.NArg() > 0 || !valid {
		return errUsage
	}
	if err := c.Bank.RenameNode(ctx, id, *nameRu, *nameEn); err != nil {
		return err
	}
	c.write(c.Stdout, "done "+id.String())
	c.bankAudit(ctx, "bank.nodes", slog.String("change", string(domain.BankNodeRenamed)), slog.String("node_id", id.String()))
	return nil
}

func (c Command) bankRetireNode(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errUsage
	}
	id, valid := domain.ParseUUID[domain.BankNodeID](args[0])
	if !valid {
		return errUsage
	}
	if err := c.Bank.RetireNode(ctx, id); err != nil {
		return err
	}
	c.write(c.Stdout, "done "+id.String())
	c.bankAudit(ctx, "bank.nodes", slog.String("change", string(domain.BankNodeRetired)), slog.String("node_id", id.String()))
	return nil
}

func (c Command) bankStructure(ctx context.Context, args []string) error {
	if len(args) != 3 || args[2] == "" {
		return errUsage
	}
	exam, examValid := domain.ParseUUID[domain.BankNodeID](args[0])
	subject, subjectValid := domain.ParseUUID[domain.BankNodeID](args[1])
	if !examValid || !subjectValid {
		return errUsage
	}
	change, err := c.Bank.SetStructure(ctx, exam, subject, args[2])
	if err != nil {
		return err
	}
	c.write(c.Stdout, "lines\t"+strconv.Itoa(change.Lines))
	c.bankAudit(ctx, "bank.structures", slog.String("change", "set"), slog.String("exam_id", exam.String()), slog.String("subject_id", subject.String()),
		slog.Int("lines", change.Lines))
	return nil
}

func takedownKindOf(args []string) (domain.SharedTaskTakedownKind, bool) {
	if len(args) != 1 {
		return "", false
	}
	switch args[0] {
	case "--ordinary":
		return domain.SharedTaskTakedownOrdinary, true
	case "--legal":
		return domain.SharedTaskTakedownLegal, true
	}
	return "", false
}

func (c Command) bankTakedown(ctx context.Context, args []string) error {
	if len(args) < 1 || args[0] == "" || strings.HasPrefix(args[0], "-") {
		return errUsage
	}
	kind, valid := takedownKindOf(args[1:])
	if !valid {
		return errUsage
	}
	key := args[0]
	result, err := c.Bank.TakeDown(ctx, key, kind)
	if err != nil {
		if result.Committed {
			c.bankAudit(ctx, "bank.takedown", slog.String("kind", string(kind)), slog.String("source_key", key), slog.String("outcome", outcomeName(err)))
		}
		return err
	}
	c.write(c.Stdout, string(domain.SharedTaskTakenDown)+"\t"+Escape(key))
	attributes := []slog.Attr{slog.String("kind", string(kind)), slog.String("source_key", key), slog.String("outcome", "ok")}
	if kind == domain.SharedTaskTakedownLegal {
		for _, line := range []struct {
			name  string
			value int64
		}{
			{"templates", result.Counts.Templates}, {"bank_tasks", result.Counts.BankTasks}, {"basket_entries", result.Counts.BasketEntries},
			{"exports", result.Counts.Exports},
		} {
			c.write(c.Stdout, line.name+"\t"+strconv.FormatInt(line.value, 10))
			attributes = append(attributes, slog.Int64(line.name, line.value))
		}
	}
	c.bankAudit(ctx, "bank.takedown", attributes...)
	return nil
}

func (c Command) bankRestore(ctx context.Context, args []string) error {
	if len(args) != 1 || args[0] == "" || strings.HasPrefix(args[0], "-") {
		return errUsage
	}
	key := args[0]
	if err := c.Bank.Restore(ctx, key); err != nil {
		return err
	}
	c.write(c.Stdout, string(domain.SharedTaskUnlisted)+"\t"+Escape(key))
	c.bankAudit(ctx, "bank.restore", slog.String("source_key", key))
	return nil
}

var bankRefusals = []error{
	bankimport.ErrUnknownSourceKey, bankimport.ErrTombstoned, bankimport.ErrWrongState, bankimport.ErrPicturesStaged, bankimport.ErrStorageBound,
	bankimport.ErrUnknownRun, bankimport.ErrRunFinished, bankimport.ErrRunFile, bankimport.ErrUnknownNode, bankimport.ErrInvalidNode, bankimport.ErrSlugTaken, bankimport.ErrInvalidStructure,
	bankimport.ErrImportFile, bankimport.ErrPictureFolder,
}

func bankRefusal(err error) error {
	for _, candidate := range bankRefusals {
		if errors.Is(err, candidate) {
			return candidate
		}
	}
	return nil
}
