package export

import (
	"context"
	"errors"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
	"ovc/backend/internal/services/bank"
	"ovc/backend/internal/services/chat"
	"ovc/backend/internal/services/files"
	"ovc/backend/internal/services/homework"
	"ovc/backend/internal/services/library"
	"ovc/backend/internal/services/schedule"
	"ovc/backend/internal/services/tutoring"
)

var errNoContentReaders = errors.New("the export builder has no readers of the owning services")

type TutorReader interface {
	ProgramExportPageIn(context.Context, repositories.Repositories, domain.UserID, domain.Role, repositories.ProgramExportCursor, int32) ([]repositories.ProgramExportLesson, error)
	StudentTutorsIn(ctx context.Context, repos repositories.Repositories, student domain.UserID) ([]tutoring.MyTutor, []domain.UserID, error)
}

type LessonReader interface {
	StudentLessonPageIn(
		ctx context.Context, repos repositories.Repositories, student domain.UserID, after schedule.LessonCursor, limit int32,
	) (schedule.ExportLessonPage, error)
}

type HomeworkReader interface {
	AssignmentsIn(
		ctx context.Context, repos repositories.Repositories, student domain.UserID, query homework.AssignmentQuery, now time.Time,
	) (homework.AssignmentPage, error)
	StudentSubmissionIn(
		ctx context.Context, repos repositories.Repositories, student domain.UserID, id domain.SubmissionID, now time.Time,
	) (homework.StudentWork, []domain.UserID, error)
}

type ChatReader interface {
	ListIn(ctx context.Context, repos repositories.Repositories, viewer domain.UserID, query chat.Query, now time.Time) (chat.Page, []domain.UserID, error)
	HistoryIn(
		ctx context.Context, repos repositories.Repositories, viewer domain.UserID, channel domain.ChannelID, query chat.HistoryQuery, now time.Time,
	) (chat.History, []domain.UserID, error)
}

type CardReader interface {
	CardsIn(
		ctx context.Context, repos repositories.Repositories, tutor domain.UserID, query tutoring.CardQuery, now time.Time,
	) (tutoring.CardPage, []domain.UserID, error)
	GroupsIn(ctx context.Context, repos repositories.Repositories, tutor domain.UserID) ([]tutoring.Group, []domain.UserID, error)
}

type TutorLessonReader interface {
	TutorLessonPageIn(
		ctx context.Context, repos repositories.Repositories, tutor domain.UserID, after schedule.LessonCursor, limit int32,
	) (schedule.ExportLessonPage, error)
}

type IssueReader interface {
	IssuesIn(
		ctx context.Context, repos repositories.Repositories, tutor domain.UserID, query homework.IssueListQuery, now time.Time,
	) (homework.IssuePage, error)
	IssueIn(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, id domain.IssueID, now time.Time) (homework.Issue, []domain.UserID, error)
	TutorSubmissionIn(
		ctx context.Context, repos repositories.Repositories, tutor domain.UserID, id domain.SubmissionID, now time.Time,
	) (homework.TutorWork, []domain.UserID, error)
}

type LibraryReader interface {
	FoldersIn(ctx context.Context, repos repositories.Repositories, tutor domain.UserID) ([]library.Folder, error)
	ListingIn(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, query library.ListingQuery, now time.Time) (library.Listing, error)
	TemplateIn(ctx context.Context, repos repositories.Repositories, tutor domain.UserID, id domain.TemplateID, now time.Time) (library.Template, error)
}

type BankReader interface {
	TaskPageIn(
		ctx context.Context, repos repositories.Repositories, tutor domain.UserID, after domain.BankTaskID, limit int32, now time.Time,
	) ([]bank.Task, error)
	BasketExportIn(ctx context.Context, repos repositories.Repositories, tutor domain.UserID) ([]bank.ExportBasketEntry, error)
}

type FileAuthorizer interface {
	ExportableFile(
		ctx context.Context, repos repositories.Repositories, viewer domain.UserID, id domain.AttachmentID, reference files.DownloadReference, now time.Time,
	) (repositories.ServableFile, error)
}

type Content struct {
	Tutors   TutorReader
	Lessons  LessonReader
	Homework HomeworkReader
	Chat     ChatReader
	Files    FileAuthorizer

	Cards        CardReader
	TutorLessons TutorLessonReader
	Issues       IssueReader
	Library      LibraryReader
	Bank         BankReader
}

func (c Content) completeForStudents() bool {
	return c.Tutors != nil && c.Lessons != nil && c.Homework != nil && c.Chat != nil && c.Files != nil
}

func (c Content) completeForTutors() bool {
	return c.Tutors != nil && c.Cards != nil && c.TutorLessons != nil && c.Issues != nil && c.Library != nil && c.Bank != nil && c.Chat != nil && c.Files != nil
}

func (c Content) complete() bool {
	return c.completeForStudents() && c.completeForTutors()
}
