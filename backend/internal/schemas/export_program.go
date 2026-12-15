package schemas

type ProgramExportFile struct {
	ID        string  `json:"id"`
	Title     string  `json:"title"`
	Filename  string  `json:"filename"`
	MediaType string  `json:"media_type"`
	Size      int64   `json:"size_bytes"`
	Path      *string `json:"path"`
}

type StudentExportProgramLesson struct {
	Program   string              `json:"program_id"`
	ID        string              `json:"id"`
	Title     string              `json:"title"`
	Body      string              `json:"body"`
	Position  int32               `json:"position"`
	Materials []ProgramExportFile `json:"materials"`
}

type TutorExportProgramLesson struct {
	Program          string              `json:"program_id"`
	ID               string              `json:"id"`
	Title            string              `json:"title"`
	Body             string              `json:"body"`
	Position         int32               `json:"position"`
	Materials        []ProgramExportFile `json:"materials"`
	Version          int64               `json:"version"`
	PublishedVersion int64               `json:"published_version"`
}
