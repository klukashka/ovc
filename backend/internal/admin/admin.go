package admin

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"strconv"
	"time"

	"ovc/backend/internal/core"
	"ovc/backend/internal/domain"
	"ovc/backend/internal/services/bankimport"
	"ovc/backend/internal/services/files"
	"ovc/backend/internal/services/meetings"
	"ovc/backend/internal/services/operators"
)

const (
	ExitOK      = 0
	ExitRefused = 1
	ExitUsage   = 2

	usage = `usage:
  ovc-admin users list [--role tutor|student] [--email <substring>] [--state unverified|active|blocked|deleted]
  ovc-admin mail hard-bounce <user-id>
  ovc-admin mail complaint <user-id>
  ovc-admin users block <email>
  ovc-admin users unblock <email>
  ovc-admin users restore <email>
  ovc-admin tutors set-quota <email> --files <bytes> --recordings <bytes>
  ovc-admin uploads inspect <attachment-id> [--after <attempt-uuid>]
  ovc-admin uploads retry-cleanup <attachment-id> --attempt <uuid>
  ovc-admin meetings status [--after <provider-id>]
  ovc-admin meetings inspect <provider-id> [--after <cycle-number>]
  ovc-admin meetings retry-cleanup <provider-id> --revision <revision>
  ovc-admin bank import <file> [--run <uuid>]
  ovc-admin bank publish <source-key>...
  ovc-admin bank unpublish <source-key>...
  ovc-admin bank status
  ovc-admin bank nodes list
  ovc-admin bank nodes add --kind subject|exam|section|topic [--parent <node-id>] [--exam <node-id>] --slug <slug> --name-ru <name> --name-en <name>
  ovc-admin bank nodes rename <node-id> --name-ru <name> --name-en <name>
  ovc-admin bank nodes retire <node-id>
  ovc-admin bank structures set <exam-id> <subject-id> <file>
  ovc-admin bank takedown <source-key> --ordinary|--legal
  ovc-admin bank restore <source-key>`
)

var errUsage = errors.New("the command line is not a known command")

type Operator struct {
	UID  string
	Name string
}

type Command struct {
	Meetings *meetings.Operator
	Service  *operators.Service
	Uploads  *files.Service
	Bank     *bankimport.Service
	Operator Operator
	Logger   *slog.Logger
	Stdout   io.Writer
	Stderr   io.Writer
}

type outcome struct {
	subcommand string
	user       *domain.UserID
	attachment *domain.AttachmentID
	err        error
}

func Report(target io.Writer, line string) {
	if _, err := fmt.Fprintln(target, line); err != nil {
		return
	}
}

func Failed(ctx context.Context, logger *slog.Logger, stderr io.Writer, operator Operator, args []string, err error) int {
	logger.LogAttrs(ctx, slog.LevelInfo, "admin.command",
		slog.String("operator_uid", operator.UID), slog.String("operator", operator.Name), slog.String("subcommand", subcommandOf(args)),
		slog.String("outcome", "failed"), slog.String("kind", core.ErrorKind(err)))
	Report(stderr, "failed: "+failureReason(err))
	return ExitRefused
}

func failureReason(err error) string {
	var refusal *core.TestControlRefusal
	var settingsError *core.SettingsError
	switch {
	case errors.As(err, &refusal):
		return refusal.Error()
	case errors.As(err, &settingsError):
		return settingsError.Error()
	}
	return core.ErrorKind(err)
}

func subcommandOf(args []string) string {
	if len(args) < 2 {
		return "unknown"
	}
	if args[0] == "bank" {
		return bankSubcommandOf(args)
	}
	switch subcommand := args[0] + " " + args[1]; subcommand {
	case "mail hard-bounce", "mail complaint", "users list", "users block", "users unblock", "users restore", "tutors set-quota", "uploads inspect", "uploads retry-cleanup", "meetings status", "meetings inspect", "meetings retry-cleanup":
		return subcommand
	}
	return "unknown"
}

func (c Command) Run(ctx context.Context, args []string) int {
	result := c.dispatch(ctx, args)
	attributes := []slog.Attr{
		slog.String("operator_uid", c.Operator.UID), slog.String("operator", c.Operator.Name),
		slog.String("subcommand", result.subcommand), slog.String("outcome", outcomeName(result.err)),
	}
	if result.user != nil {
		attributes = append(attributes, slog.String("user_id", result.user.String()))
	}
	if result.attachment != nil {
		attributes = append(attributes, slog.String("attachment_id", result.attachment.String()))
	}
	if result.err != nil && !refused(result.err) && !errors.Is(result.err, errUsage) {
		attributes = append(attributes, slog.String("kind", core.ErrorKind(result.err)))
	}
	c.Logger.LogAttrs(ctx, slog.LevelInfo, "admin.command", attributes...)
	switch {
	case result.err == nil:
		return ExitOK
	case errors.Is(result.err, errUsage):
		c.write(c.Stderr, usage)
		return ExitUsage
	case refused(result.err):
		c.write(c.Stderr, "refused: "+refusal(result.err).Error())
		return ExitRefused
	}
	c.write(c.Stderr, "failed: "+core.ErrorKind(result.err))
	return ExitRefused
}

func (c Command) dispatch(ctx context.Context, args []string) outcome {
	if len(args) < 2 {
		return outcome{subcommand: "unknown", err: errUsage}
	}
	subcommand := args[0] + " " + args[1]
	rest := args[2:]
	switch subcommand {
	case "meetings status", "meetings inspect", "meetings retry-cleanup":
		return outcome{subcommand: subcommand, err: c.meeting(ctx, subcommand, rest)}
	case "mail hard-bounce", "mail complaint":
		if len(rest) != 1 {
			return outcome{subcommand: subcommand, err: errUsage}
		}
		id, valid := domain.ParseUUID[domain.UserID](rest[0])
		if !valid {
			return outcome{subcommand: subcommand, err: errUsage}
		}
		err := c.Service.HoldOptionalEmail(ctx, id)
		if err == nil {
			c.write(c.Stdout, "done "+id.String())
		}
		return outcome{subcommand: subcommand, user: &id, err: err}
	case "users list":
		return outcome{subcommand: subcommand, err: c.list(ctx, rest)}
	case "users block":
		return c.change(ctx, subcommand, rest, c.Service.Block)
	case "users unblock":
		return c.change(ctx, subcommand, rest, c.Service.Unblock)
	case "users restore":
		return c.change(ctx, subcommand, rest, c.Service.Restore)
	case "uploads inspect", "uploads retry-cleanup":
		return c.upload(ctx, subcommand, rest)
	case "tutors set-quota":
		return c.setQuota(ctx, subcommand, rest)
	}
	if args[0] == "bank" {
		return c.bank(ctx, args)
	}
	return outcome{subcommand: "unknown", err: errUsage}
}

func (c Command) list(ctx context.Context, args []string) error {
	flags := c.flags("users list")
	role := flags.String("role", "", "")
	email := flags.String("email", "", "")
	state := flags.String("state", "", "")
	if err := flags.Parse(args); err != nil || flags.NArg() > 0 {
		return errUsage
	}
	filter := operators.Filter{}
	if *role != "" {
		parsed := domain.Role(*role)
		if parsed != domain.RoleTutor && parsed != domain.RoleStudent {
			return errUsage
		}
		filter.Role = &parsed
	}
	if *state != "" {
		parsed := domain.AccountState(*state)
		if parsed != domain.AccountUnverified && parsed != domain.AccountActive && parsed != domain.AccountBlocked && parsed != domain.AccountDeleted {
			return errUsage
		}
		filter.State = &parsed
	}
	if *email != "" {
		filter.Email = email
	}
	accounts, err := c.Service.List(ctx, filter)
	if err != nil {
		return err
	}
	for _, account := range accounts {
		c.write(c.Stdout, fmt.Sprintf("%s\t%s\t%s\t%s\t%s", account.ID, account.Role, account.State, account.Email, account.CreatedAt.UTC().Format(time.RFC3339)))
	}
	return nil
}

func (c Command) change(ctx context.Context, subcommand string, args []string, action func(context.Context, string) (domain.UserID, error)) outcome {
	if len(args) != 1 || args[0] == "" {
		return outcome{subcommand: subcommand, err: errUsage}
	}
	user, err := action(ctx, args[0])
	result := outcome{subcommand: subcommand, err: err}
	if user != (domain.UserID{}) {
		result.user = &user
	}
	if err == nil {
		c.write(c.Stdout, "done "+user.String())
	}
	return result
}

func (c Command) setQuota(ctx context.Context, subcommand string, args []string) outcome {
	if len(args) < 1 || args[0] == "" {
		return outcome{subcommand: subcommand, err: errUsage}
	}
	flags := c.flags(subcommand)
	files := flags.String("files", "", "")
	recordings := flags.String("recordings", "", "")
	if err := flags.Parse(args[1:]); err != nil || flags.NArg() > 0 {
		return outcome{subcommand: subcommand, err: errUsage}
	}
	fileBytes, fileErr := strconv.ParseInt(*files, 10, 64)
	recordingBytes, recordingErr := strconv.ParseInt(*recordings, 10, 64)
	if fileErr != nil || recordingErr != nil {
		return outcome{subcommand: subcommand, err: errUsage}
	}
	return c.change(ctx, subcommand, args[:1], func(ctx context.Context, email string) (domain.UserID, error) {
		return c.Service.SetQuota(ctx, email, fileBytes, recordingBytes)
	})
}

func (c Command) flags(name string) *flag.FlagSet {
	flags := flag.NewFlagSet(name, flag.ContinueOnError)
	flags.SetOutput(io.Discard)
	return flags
}

func (c Command) write(target io.Writer, line string) {
	if _, err := fmt.Fprintln(target, line); err != nil {
		c.Logger.LogAttrs(context.Background(), slog.LevelWarn, "admin.output.failed", slog.String("kind", core.ErrorKind(err)))
	}
}

var refusals = []error{meetings.ErrRecoveryNotFound, meetings.ErrRecoveryRetryRefused, meetings.ErrRecoveryInput, operators.ErrUnknownAccount, operators.ErrUnknownID, operators.ErrImpossibleState, operators.ErrWrongRole, operators.ErrInvalidQuota, files.ErrNotFound, files.ErrUploadCleanupActive}

func refusal(err error) error {
	for _, candidate := range refusals {
		if errors.Is(err, candidate) {
			return candidate
		}
	}
	return bankRefusal(err)
}

func refused(err error) bool {
	return refusal(err) != nil
}

func outcomeName(err error) string {
	switch {
	case err == nil:
		return "ok"
	case errors.Is(err, errUsage):
		return "usage"
	case refused(err):
		return "refused"
	}
	return "failed"
}
