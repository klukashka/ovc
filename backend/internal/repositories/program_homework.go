package repositories

import (
	"context"
	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type ProgramIssueChoice = dbgen.ProgramHomeworkChoicesRow
type StudentProgramAssignment = dbgen.StudentProgramHomeworkRow

func (r Programs) HomeworkChoices(ctx context.Context, p Program, lesson domain.ProgramLessonID, after *domain.IssueID, attachedOnly bool) ([]ProgramIssueChoice, error) {
	rows, err := r.queries.ProgramHomeworkChoices(ctx, dbgen.ProgramHomeworkChoicesParams{ProgramID: p.ID, LessonID: lesson, AttachedOnly: attachedOnly, AfterID: optionalUUID(after)})
	return one(rows, err, "list program homework choices")
}
func (r Programs) SetHomework(ctx context.Context, p Program, lesson domain.ProgramLessonID, issue domain.IssueID, version int64, attach bool) (bool, error) {
	changed, err := r.queries.ProgramHomeworkBump(ctx, dbgen.ProgramHomeworkBumpParams{ProgramID: p.ID, ID: lesson, Version: version})
	if err != nil || changed == 0 {
		return applied(changed, err, "check homework draft version")
	}
	if attach {
		changed, err = r.queries.ProgramHomeworkAttach(ctx, dbgen.ProgramHomeworkAttachParams{ProgramID: p.ID, LessonID: lesson, IssueID: issue})
	} else {
		changed, err = r.queries.ProgramHomeworkDetach(ctx, dbgen.ProgramHomeworkDetachParams{ProgramID: p.ID, LessonID: lesson, IssueID: issue})
	}
	return applied(changed, err, "update program homework")
}
func (r Programs) ReleaseHomework(ctx context.Context, p Program, lesson domain.ProgramLessonID) (bool, error) {
	ok, err := r.queries.ProgramHomeworkCanPublish(ctx, dbgen.ProgramHomeworkCanPublishParams{ProgramID: p.ID, LessonID: lesson})
	if !ok || err != nil {
		return false, done(err, "check published recipients")
	}
	if err := r.queries.ClearReleasedProgramHomework(ctx, dbgen.ClearReleasedProgramHomeworkParams{ProgramID: p.ID, LessonID: lesson}); err != nil {
		return false, done(err, "replace program homework")
	}
	err = r.queries.ReleaseProgramHomework(ctx, dbgen.ReleaseProgramHomeworkParams{ProgramID: p.ID, LessonID: lesson})
	return err == nil, done(err, "publish program homework")
}
func (r Programs) StudentHomework(ctx context.Context, student domain.UserID, program *domain.ProgramID, submission *domain.SubmissionID) ([]StudentProgramAssignment, error) {
	rows, err := r.queries.StudentProgramHomework(ctx, dbgen.StudentProgramHomeworkParams{StudentID: student, ProgramID: optionalUUID(program), SubmissionID: optionalUUID(submission)})
	return one(rows, err, "read student program homework")
}

type ProgramLessonLink = dbgen.TutorProgramLessonsOfIssueRow

func (r Programs) LessonsOfIssue(ctx context.Context, tutor domain.UserID, issue domain.IssueID) ([]ProgramLessonLink, error) {
	rows, err := r.queries.TutorProgramLessonsOfIssue(ctx, dbgen.TutorProgramLessonsOfIssueParams{TutorID: tutor, IssueID: issue})
	return one(rows, err, "list linked program lessons")
}

type GroupProgramReader = dbgen.ProgramGroupNewReadersRow

func (r Programs) NewReaders(ctx context.Context, p Program, lesson domain.ProgramLessonID) ([]GroupProgramReader, error) {
	rows, err := r.queries.ProgramGroupNewReaders(ctx, dbgen.ProgramGroupNewReadersParams{ProgramID: p.ID, LessonID: lesson})
	return one(rows, err, "list new program readers")
}
func (r Programs) AddReader(ctx context.Context, p Program, lesson domain.ProgramLessonID, card domain.RelationshipID, version int64) (bool, error) {
	rows, err := r.queries.GrantGroupProgramReader(ctx, dbgen.GrantGroupProgramReaderParams{ProgramID: p.ID, LessonID: lesson, RelationshipID: card, PublishedVersion: version})
	if rows == 0 || err != nil {
		return applied(rows, err, "grant group program reader")
	}
	ok, err := r.queries.AllProgramHomeworkMatches(ctx, dbgen.AllProgramHomeworkMatchesParams{ProgramID: p.ID, LessonID: lesson})
	return one(ok, err, "check homework after audience change")
}
