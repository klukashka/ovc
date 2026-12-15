package domain

type ProgramID [16]byte

type ProgramLessonID [16]byte

func (id ProgramLessonID) String() string {
	return formatUUID(id)
}

func (id ProgramID) String() string { return formatUUID(id) }
