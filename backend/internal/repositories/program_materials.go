package repositories

import (
	"context"
	"ovc/backend/internal/dbgen"
	"ovc/backend/internal/domain"
)

type ProgramMaterial = dbgen.ReadProgramMaterialsRow

func (r Programs) Materials(ctx context.Context, viewer domain.UserID, program domain.ProgramID, lesson domain.ProgramLessonID) ([]ProgramMaterial, error) {
	rows, err := r.queries.ReadProgramMaterials(ctx, dbgen.ReadProgramMaterialsParams{Viewer: viewer, ProgramID: optionalUUID(&program), LessonID: optionalUUID(&lesson)})
	return one(rows, err, "read visible program materials")
}

func (r Programs) CheckMaterialLesson(ctx context.Context, viewer domain.UserID, program domain.ProgramID, lesson domain.ProgramLessonID) error {
	id, err := r.queries.VisibleProgramMaterialLesson(ctx, dbgen.VisibleProgramMaterialLessonParams{Viewer: viewer, ProgramID: program, LessonID: lesson})
	_, err = one(id, err, "check program material lesson access")
	return err
}

func (r Programs) LockMaterialDraft(ctx context.Context, program domain.ProgramID, lesson domain.ProgramLessonID, material domain.MaterialID, attach bool) (int64, error) {
	version, err := r.queries.LockProgramMaterialDraft(ctx, dbgen.LockProgramMaterialDraftParams{ProgramID: program, LessonID: lesson, MaterialID: material, Attach: attach})
	return one(version, err, "lock scoped program material draft")
}

func (r Programs) SetMaterial(ctx context.Context, p Program, lesson domain.ProgramLessonID, material domain.MaterialID, version int64, attach bool) (bool, error) {
	n, err := r.queries.ProgramHomeworkBump(ctx, dbgen.ProgramHomeworkBumpParams{ProgramID: p.ID, ID: lesson, Version: version})
	if err != nil || n == 0 {
		return applied(n, err, "check lesson draft version")
	}
	if attach {
		n, err = r.queries.AttachProgramMaterial(ctx, dbgen.AttachProgramMaterialParams{ProgramID: p.ID, LessonID: lesson, MaterialID: material})
	} else {
		n, err = r.queries.DetachProgramMaterial(ctx, dbgen.DetachProgramMaterialParams{ProgramID: optionalUUID(&p.ID), LessonID: optionalUUID(&lesson), MaterialID: optionalUUID(&material)})
	}
	return applied(n, err, "update program material")
}

func (r Programs) releaseMaterials(ctx context.Context, p Program, lesson domain.ProgramLessonID) error {
	programID, lessonID := optionalUUID(&p.ID), optionalUUID(&lesson)
	if err := r.queries.ClearPublishedProgramMaterials(ctx, dbgen.ClearPublishedProgramMaterialsParams{ProgramID: programID, LessonID: lessonID}); err != nil {
		return done(err, "clear published program materials")
	}
	return done(r.queries.PublishProgramMaterials(ctx, dbgen.PublishProgramMaterialsParams{ProgramID: programID, LessonID: lessonID}), "publish program materials")
}

func (r Programs) PurgeTutorBatch(ctx context.Context, tutor domain.UserID, batch int32) (int64, error) {
	count, err := r.queries.PurgeProgramReadersOfTutor(ctx, dbgen.PurgeProgramReadersOfTutorParams{TutorID: tutor, BatchSize: batch})
	if count > 0 || err != nil {
		return count, done(err, "purge program rows")
	}
	count, err = r.queries.PurgeProgramMaterialsOfTutor(ctx, dbgen.PurgeProgramMaterialsOfTutorParams{TutorID: tutor, BatchSize: batch})
	if count > 0 || err != nil {
		return count, done(err, "purge program rows")
	}
	count, err = r.queries.PurgeProgramHomeworkOfTutor(ctx, dbgen.PurgeProgramHomeworkOfTutorParams{TutorID: tutor, BatchSize: batch})
	if count > 0 || err != nil {
		return count, done(err, "purge program rows")
	}
	count, err = r.queries.PurgeProgramPublicationsOfTutor(ctx, dbgen.PurgeProgramPublicationsOfTutorParams{TutorID: tutor, BatchSize: batch})
	if count > 0 || err != nil {
		return count, done(err, "purge program rows")
	}
	count, err = r.queries.PurgeProgramLessonsOfTutor(ctx, dbgen.PurgeProgramLessonsOfTutorParams{TutorID: tutor, BatchSize: batch})
	if count > 0 || err != nil {
		return count, done(err, "purge program rows")
	}
	count, err = r.queries.PurgeProgramsOfTutor(ctx, dbgen.PurgeProgramsOfTutorParams{TutorID: tutor, BatchSize: batch})
	return count, done(err, "purge programs")
}
func (r Programs) PurgeStudentReaders(ctx context.Context, student domain.UserID, batch int32) (int64, error) {
	count, err := r.queries.PurgeProgramReadersOfStudent(ctx, dbgen.PurgeProgramReadersOfStudentParams{StudentID: student, BatchSize: batch})
	return count, done(err, "purge student program grants")
}
