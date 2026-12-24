package core

import "ovc/backend/internal/domain"

type ExportSheetText struct {
	Title   string
	Headers []string
}

type ExportSheet string

const (
	ExportSheetBalanceHistory ExportSheet = "balance_history"
	ExportSheetStudentMarks   ExportSheet = "payment_marks"
	ExportSheetLedger         ExportSheet = "ledger_entries"
	ExportSheetPayments       ExportSheet = "payments"
	ExportSheetRecords        ExportSheet = "finance_records"
	ExportSheetReports        ExportSheet = "monthly_reports"

	ExportSheetProgram  ExportSheet = "program_lessons"
	ExportSheetTutors   ExportSheet = "tutors"
	ExportSheetLessons  ExportSheet = "lessons"
	ExportSheetHomework ExportSheet = "homework"
	ExportSheetAnswers  ExportSheet = "answers"
	ExportSheetFeedback ExportSheet = "feedback"
	ExportSheetMessages ExportSheet = "messages"
	ExportSheetFiles    ExportSheet = "files"

	ExportSheetStudents     ExportSheet = "students"
	ExportSheetGroups       ExportSheet = "groups"
	ExportSheetGroupMembers ExportSheet = "group_members"
	ExportSheetSeries       ExportSheet = "series"
	ExportSheetIssues       ExportSheet = "issues"
	ExportSheetSubmissions  ExportSheet = "submissions"
	ExportSheetReviews      ExportSheet = "reviews"
	ExportSheetLibrary      ExportSheet = "library"
	ExportSheetBankTasks    ExportSheet = "bank_tasks"
	ExportSheetBasket       ExportSheet = "basket"
)

type ExportColumn struct {
	Key  string
	Date bool
}

type ExportText struct {
	Account        ExportSheetText
	RoleNames      map[domain.Role]string
	Sheets         map[ExportSheet]ExportSheetText
	TutorSheets    map[ExportSheet]ExportSheetText
	Labels         map[domain.LabelKind]string
	You            string
	MessageRemoved string
	NotAvailable   string
	Yes            string
	No             string
}

func StudentExportSheets() []ExportSheet {
	return []ExportSheet{
		ExportSheetTutors, ExportSheetProgram, ExportSheetLessons, ExportSheetHomework, ExportSheetAnswers, ExportSheetFeedback, ExportSheetBalanceHistory, ExportSheetStudentMarks, ExportSheetMessages, ExportSheetFiles,
	}
}

func StudentExportColumns(sheet ExportSheet) []ExportColumn {
	switch sheet {
	case ExportSheetTutors:
		return []ExportColumn{
			{Key: "tutor.name"}, {Key: "state"}, {Key: "tutor.subjects"}, {Key: "tutor.bio"}, {Key: "ended_at", Date: true}, {Key: "ended_by"},
			{Key: "account_closed_until", Date: true},
		}
	case ExportSheetProgram:
		return []ExportColumn{{Key: "program_id"}, {Key: "id"}, {Key: "position"}, {Key: "title"}, {Key: "body"}, {Key: "materials.path"}}
	case ExportSheetLessons:
		return []ExportColumn{
			{Key: "title"}, {Key: "starts_at", Date: true}, {Key: "ends_at", Date: true}, {Key: "status"}, {Key: "took_place"}, {Key: "timezone"},
			{Key: "audience.label"}, {Key: "tutor.name"}, {Key: "description"}, {Key: "cancelled_at", Date: true}, {Key: "materials.path"},
		}
	case ExportSheetHomework:
		return []ExportColumn{
			{Key: "title"}, {Key: "tutor.name"}, {Key: "status"}, {Key: "late"}, {Key: "deadline_at", Date: true}, {Key: "issued_at", Date: true},
			{Key: "submitted_at", Date: true}, {Key: "checked_at", Date: true}, {Key: "feedback_excerpt"}, {Key: "issued_before_reclaim"},
		}
	case ExportSheetAnswers:
		return []ExportColumn{
			{Key: "title"}, {Key: "blocks.prompt"}, {Key: "answers.value.text"}, {Key: "blocks.options.text"}, {Key: "answers.files.path"},
			{Key: "revealed.questions.accepted_answers"}, {Key: "revealed.questions.explanation"},
		}
	case ExportSheetFeedback:
		return []ExportColumn{
			{Key: "title"}, {Key: "review.feedback"}, {Key: "blocks.prompt"}, {Key: "review.items.comment"}, {Key: "review.items.corrected_files.path"},
		}
	case ExportSheetBalanceHistory:
		return []ExportColumn{{Key: "tutor_name"}, {Key: "entries.created_at", Date: true}, {Key: "entries.kind"}, {Key: "entries.amount"}, {Key: "entries.starts_at", Date: true}, {Key: "entries.lesson_title"}, {Key: "entries.group"}, {Key: "entries.attendance"}, {Key: "entries.reason"}, {Key: "entries.note"}, {Key: "entries.id"}, {Key: "entries.reversed_entry_id"}}
	case ExportSheetStudentMarks:
		return []ExportColumn{{Key: "tutor_name"}, {Key: "marks.paid_on"}, {Key: "marks.amount"}, {Key: "marks.note"}, {Key: "marks.state"}, {Key: "marks.reject_reason"}, {Key: "marks.id"}, {Key: "marks.payment_entry_id"}}
	case ExportSheetMessages:
		return []ExportColumn{
			{Key: "channel.label"}, {Key: "messages.created_at", Date: true}, {Key: "messages.sender_label"}, {Key: "messages.body"},
			{Key: "messages.edited_at", Date: true}, {Key: "messages.reply_to.preview"}, {Key: "messages.attachments.path"},
			{Key: "messages.reactions.reaction"},
		}
	case ExportSheetFiles:
		return []ExportColumn{{Key: "path"}, {Key: "filename"}, {Key: "media_type"}, {Key: "size_bytes"}, {Key: "sha256"}, {Key: "references"}}
	case ExportSheetStudents, ExportSheetGroups, ExportSheetGroupMembers, ExportSheetSeries, ExportSheetIssues, ExportSheetSubmissions,
		ExportSheetLedger, ExportSheetPayments, ExportSheetRecords, ExportSheetReports, ExportSheetReviews, ExportSheetLibrary, ExportSheetBankTasks, ExportSheetBasket:
	}
	return nil
}

func TutorExportSheets() []ExportSheet {
	return []ExportSheet{
		ExportSheetStudents, ExportSheetGroups, ExportSheetGroupMembers, ExportSheetProgram, ExportSheetLessons, ExportSheetSeries, ExportSheetIssues,
		ExportSheetSubmissions, ExportSheetAnswers, ExportSheetReviews, ExportSheetLibrary, ExportSheetLedger, ExportSheetPayments, ExportSheetRecords, ExportSheetReports, ExportSheetBankTasks, ExportSheetBasket,
		ExportSheetMessages, ExportSheetFiles,
	}
}

func TutorExportColumns(sheet ExportSheet) []ExportColumn {
	switch sheet {
	case ExportSheetStudents:
		return []ExportColumn{
			{Key: "display_name"}, {Key: "state"}, {Key: "email"}, {Key: "email_erased"}, {Key: "account.name"}, {Key: "account.email"},
			{Key: "groups.name"}, {Key: "notes"}, {Key: "invitation.status"}, {Key: "invitation.expires_at", Date: true},
			{Key: "linked_at", Date: true}, {Key: "ended_at", Date: true}, {Key: "ended_by"}, {Key: "created_at", Date: true},
		}
	case ExportSheetGroups:
		return []ExportColumn{{Key: "name"}, {Key: "colour"}, {Key: "archived_at", Date: true}, {Key: "members.display_name"}}
	case ExportSheetGroupMembers:
		return []ExportColumn{{Key: "name"}, {Key: "members.display_name"}, {Key: "members.name"}, {Key: "members.added_at", Date: true}}
	case ExportSheetProgram:
		return []ExportColumn{{Key: "program_id"}, {Key: "id"}, {Key: "position"}, {Key: "title"}, {Key: "body"}, {Key: "materials.path"}}
	case ExportSheetLessons:
		return []ExportColumn{
			{Key: "title"}, {Key: "starts_at", Date: true}, {Key: "ends_at", Date: true}, {Key: "status"}, {Key: "took_place"}, {Key: "timezone"},
			{Key: "audience.label"}, {Key: "audience.members.label"}, {Key: "description"}, {Key: "cancelled_at", Date: true}, {Key: "series_id"},
			{Key: "materials.path"}, {Key: "private_note"},
		}
	case ExportSheetSeries:
		return []ExportColumn{
			{Key: "id"}, {Key: "weekdays"}, {Key: "start"}, {Key: "duration_minutes"}, {Key: "timezone"}, {Key: "first_date"}, {Key: "end_date"},
			{Key: "count"}, {Key: "interval_weeks"},
		}
	case ExportSheetIssues:
		return []ExportColumn{
			{Key: "title"}, {Key: "audience.display_name"}, {Key: "status"}, {Key: "answer_policy"}, {Key: "deadline_at", Date: true},
			{Key: "issued_at", Date: true}, {Key: "withdrawn_at", Date: true}, {Key: "max_points"}, {Key: "blocks.material.path"},
		}
	case ExportSheetSubmissions:
		return []ExportColumn{
			{Key: "title"}, {Key: "student.display_name"}, {Key: "status"}, {Key: "late"}, {Key: "issued_before_reclaim"},
			{Key: "submitted_at", Date: true}, {Key: "checked_at", Date: true}, {Key: "auto_points"}, {Key: "final_points"}, {Key: "max_points"},
			{Key: "percentage"},
		}
	case ExportSheetAnswers:
		return []ExportColumn{
			{Key: "title"}, {Key: "student.display_name"}, {Key: "blocks.prompt"}, {Key: "answers.value.text"}, {Key: "blocks.options.text"},
			{Key: "answers.files.path"}, {Key: "answers.auto_points"}, {Key: "blocks.accepted_answers"},
		}
	case ExportSheetReviews:
		return []ExportColumn{
			{Key: "title"}, {Key: "student.display_name"}, {Key: "revisions.published_at", Date: true}, {Key: "revisions.feedback"},
			{Key: "blocks.prompt"}, {Key: "revisions.items.points"}, {Key: "revisions.items.comment"}, {Key: "revisions.items.corrected_files.path"},
		}
	case ExportSheetLibrary:
		return []ExportColumn{
			{Key: "kind"}, {Key: "title"}, {Key: "path.name"}, {Key: "filename"}, {Key: "file_path"}, {Key: "question_count"}, {Key: "max_points"},
			{Key: "updated_at", Date: true},
		}
	case ExportSheetBankTasks:
		return []ExportColumn{
			{Key: "title"}, {Key: "folder_id"}, {Key: "subject.name"}, {Key: "exam.name"}, {Key: "section.name"}, {Key: "topic.name"}, {Key: "part"},
			{Key: "line"}, {Key: "blocks"}, {Key: "source_names"},
		}
	case ExportSheetBasket:
		return []ExportColumn{
			{Key: "position"}, {Key: "bank"}, {Key: "title"}, {Key: "subject.name"}, {Key: "section.name"}, {Key: "topic.name"}, {Key: "source_name"},
		}
	case ExportSheetLedger:
		return []ExportColumn{{Key: "created_at", Date: true}, {Key: "student"}, {Key: "ledger_kind"}, {Key: "kind"}, {Key: "signed_amount"}, {Key: "starts_at", Date: true}, {Key: "lesson_title"}, {Key: "participant_relationship_id"}, {Key: "reason"}, {Key: "note"}, {Key: "note_visible"}, {Key: "id"}, {Key: "ledger_id"}, {Key: "reversed_entry_id"}, {Key: "transfer_id"}}
	case ExportSheetPayments:
		return []ExportColumn{{Key: "source"}, {Key: "entry_student"}, {Key: "entry_id"}, {Key: "entry_mark_id"}, {Key: "entry_payment_date"}, {Key: "entry_amount"}, {Key: "entry_note"}, {Key: "mark_student"}, {Key: "mark_id"}, {Key: "mark_paid_on"}, {Key: "mark_amount"}, {Key: "mark_note"}, {Key: "mark_state"}, {Key: "mark_reject_reason"}, {Key: "mark_payment_entry_id"}}
	case ExportSheetRecords:
		return []ExportColumn{{Key: "kind"}, {Key: "occurred_on"}, {Key: "amount"}, {Key: "category"}, {Key: "note"}}
	case ExportSheetReports:
		return []ExportColumn{{Key: "current.month"}, {Key: "current.earned"}, {Key: "current.received"}, {Key: "current.corrections_up"}, {Key: "current.corrections_down"}, {Key: "current.other_income"}, {Key: "current.expenses"}, {Key: "current.net"}, {Key: "current.held"}, {Key: "current.cancelled"}, {Key: "current.load_minutes"}, {Key: "forecast.amount"}, {Key: "forecast.lessons"}, {Key: "forecast.unpriced"}, {Key: "forecast.awaiting_charge"}}
	case ExportSheetMessages, ExportSheetFiles:
		return StudentExportColumns(sheet)
	case ExportSheetBalanceHistory, ExportSheetStudentMarks, ExportSheetTutors, ExportSheetHomework, ExportSheetFeedback:
	}
	return nil
}

var exportTexts = map[domain.Language]ExportText{
	domain.LanguageEnglish: {
		Account: ExportSheetText{
			Title:   "Account",
			Headers: []string{"Name", "Email", "Role", "Language", "Timezone", "Created (%s)"},
		},
		RoleNames: map[domain.Role]string{domain.RoleTutor: "Tutor", domain.RoleStudent: "Student"},
		Sheets: map[ExportSheet]ExportSheetText{
			ExportSheetTutors: {Title: "Tutors", Headers: []string{
				"Tutor", "State", "Subjects", "About", "Ended (%s)", "Ended by", "Account closed until (%s)",
			}},
			ExportSheetLessons: {Title: "Lessons", Headers: []string{
				"Title", "Starts (%s)", "Ends (%s)", "Status", "Took place", "Lesson timezone", "Audience", "Tutor", "Description", "Cancelled (%s)",
				"Materials",
			}},
			ExportSheetHomework: {Title: "Homework", Headers: []string{
				"Title", "Tutor", "Status", "Late", "Deadline (%s)", "Issued (%s)", "Submitted (%s)", "Checked (%s)", "Feedback", "Issued before reclaim",
			}},
			ExportSheetAnswers: {Title: "Answers", Headers: []string{
				"Assignment", "Question", "Answer", "Chosen options", "Files", "Correct answer", "Explanation",
			}},
			ExportSheetFeedback: {Title: "Feedback", Headers: []string{
				"Assignment", "Feedback", "Question", "Comment", "Corrected files",
			}},
			ExportSheetProgram:        {Title: "Program lessons", Headers: []string{"Program", "Lesson ID", "Position", "Title", "Content", "Materials"}},
			ExportSheetBalanceHistory: {Title: "Balance history", Headers: []string{"Tutor", "Written (%s)", "Kind", "Amount", "Lesson start (%s)", "Lesson", "Group", "Attendance", "Reason", "Note", "Entry ID", "Reversed entry ID"}},
			ExportSheetStudentMarks:   {Title: "Payment marks", Headers: []string{"Tutor", "Payment date", "Amount", "Note", "State", "Rejection reason", "Mark ID", "Payment ID"}},
			ExportSheetMessages: {Title: "Messages", Headers: []string{
				"Chat", "Sent (%s)", "Sender", "Text", "Edited (%s)", "Reply to", "Files", "Reactions",
			}},
			ExportSheetFiles: {Title: "Files", Headers: []string{
				"Path", "Original name", "Media type", "Size in bytes", "SHA-256", "Referenced by",
			}},
		},
		TutorSheets: map[ExportSheet]ExportSheetText{
			ExportSheetStudents: {Title: "Students", Headers: []string{
				"Name on the card", "State", "Card email", "Email erased", "Account name", "Account email", "Groups", "Notes", "Invitation",
				"Invitation expires (%s)", "Linked (%s)", "Ended (%s)", "Ended by", "Created (%s)",
			}},
			ExportSheetGroups:       {Title: "Groups", Headers: []string{"Group", "Colour", "Archived (%s)", "Members"}},
			ExportSheetGroupMembers: {Title: "Group members", Headers: []string{"Group", "Name on the card", "Account name", "Added (%s)"}},
			ExportSheetLessons: {Title: "Lessons", Headers: []string{
				"Title", "Starts (%s)", "Ends (%s)", "Status", "Took place", "Lesson timezone", "Audience", "Members", "Description", "Cancelled (%s)",
				"Series", "Materials", "Notes and plan",
			}},
			ExportSheetSeries: {Title: "Series", Headers: []string{
				"Series", "Weekdays", "Start", "Duration in minutes", "Timezone", "First date", "End date", "Count", "Interval in weeks",
			}},
			ExportSheetIssues: {Title: "Issued work", Headers: []string{
				"Title", "Audience", "Status", "Answers shown", "Deadline (%s)", "Issued (%s)", "Withdrawn (%s)", "Maximum points", "Materials",
			}},
			ExportSheetSubmissions: {Title: "Submissions", Headers: []string{
				"Assignment", "Student", "Status", "Late", "Issued before reclaim", "Submitted (%s)", "Checked (%s)", "Automatic points", "Final points",
				"Maximum points", "Percentage",
			}},
			ExportSheetAnswers: {Title: "Answers", Headers: []string{
				"Assignment", "Student", "Question", "Answer", "Chosen options", "Files", "Automatic points", "Accepted answers",
			}},
			ExportSheetReviews: {Title: "Reviews", Headers: []string{
				"Assignment", "Student", "Published (%s)", "Feedback", "Question", "Points", "Comment", "Corrected files",
			}},
			ExportSheetLibrary: {Title: "Library", Headers: []string{
				"Kind", "Title", "Folder", "File name", "File", "Questions", "Maximum points", "Updated (%s)",
			}},
			ExportSheetBankTasks: {Title: "Bank tasks", Headers: []string{
				"Title", "Folder", "Subject", "Exam", "Section", "Topic", "Part", "Line", "Blocks", "Sources",
			}},
			ExportSheetBasket: {Title: "Basket", Headers: []string{
				"Position", "Bank", "Title", "Subject", "Section", "Topic", "Source",
			}},
			ExportSheetProgram:  {Title: "Program lessons", Headers: []string{"Program", "Lesson ID", "Position", "Title", "Content", "Materials"}},
			ExportSheetLedger:   {Title: "Ledger", Headers: []string{"Written (%s)", "Student", "Ledger kind", "Entry kind", "Amount", "Lesson start (%s)", "Lesson", "Participant ID", "Reason", "Note", "Note visible", "Entry ID", "Ledger ID", "Reversed entry ID", "Transfer ID"}},
			ExportSheetPayments: {Title: "Payments", Headers: []string{"Source", "Student (payment)", "Payment ID", "Original mark ID", "Payment date", "Payment amount", "Tutor note", "Student (mark)", "Mark ID", "Marked date", "Marked amount", "Student note", "State", "Rejection reason", "Linked payment ID"}},
			ExportSheetRecords:  {Title: "Income and expenses", Headers: []string{"Kind", "Date", "Amount", "Category", "Note"}},
			ExportSheetReports:  {Title: "Monthly report", Headers: []string{"Month", "Earned", "Received", "Upward corrections", "Downward corrections", "Other income", "Expenses", "Net", "Held", "Cancelled", "Minutes", "Forecast", "Forecast lessons", "Unpriced", "Awaiting charge"}},
			ExportSheetMessages: {Title: "Messages", Headers: []string{
				"Chat", "Sent (%s)", "Sender", "Text", "Edited (%s)", "Reply to", "Files", "Reactions",
			}},
			ExportSheetFiles: {Title: "Files", Headers: []string{
				"Path", "Original name", "Media type", "Size in bytes", "SHA-256", "Referenced by",
			}},
		},
		Labels: map[domain.LabelKind]string{
			domain.LabelIndividual: "Individual lesson", domain.LabelGroup: "Group lesson", domain.LabelRemovedStudent: "Removed student",
			domain.LabelFormerStudent: "Former student", domain.LabelDeletedAccount: "Deleted account", domain.LabelDeletedUser: "Deleted user",
		},
		You: "You", MessageRemoved: "Message removed", NotAvailable: "not available", Yes: "Yes", No: "No",
	},
	domain.LanguageRussian: {
		Account: ExportSheetText{
			Title:   "Аккаунт",
			Headers: []string{"Имя", "Электронная почта", "Роль", "Язык", "Часовой пояс", "Создан (%s)"},
		},
		RoleNames: map[domain.Role]string{domain.RoleTutor: "Преподаватель", domain.RoleStudent: "Ученик"},
		Sheets: map[ExportSheet]ExportSheetText{
			ExportSheetTutors: {Title: "Преподаватели", Headers: []string{
				"Преподаватель", "Состояние", "Предметы", "О себе", "Завершено (%s)", "Кем завершено", "Аккаунт закрыт до (%s)",
			}},
			ExportSheetLessons: {Title: "Уроки", Headers: []string{
				"Название", "Начало (%s)", "Конец (%s)", "Статус", "Состоялся", "Часовой пояс урока", "Участники", "Преподаватель", "Описание",
				"Отменён (%s)", "Материалы",
			}},
			ExportSheetHomework: {Title: "Домашние задания", Headers: []string{
				"Название", "Преподаватель", "Статус", "С опозданием", "Срок (%s)", "Выдано (%s)", "Сдано (%s)", "Проверено (%s)", "Отзыв",
				"Выдано до восстановления",
			}},
			ExportSheetAnswers: {Title: "Ответы", Headers: []string{
				"Задание", "Вопрос", "Ответ", "Выбранные варианты", "Файлы", "Правильный ответ", "Пояснение",
			}},
			ExportSheetFeedback: {Title: "Отзывы", Headers: []string{
				"Задание", "Отзыв", "Вопрос", "Комментарий", "Исправленные файлы",
			}},
			ExportSheetProgram:        {Title: "Уроки программ", Headers: []string{"Программа", "Идентификатор урока", "Позиция", "Название", "Содержание", "Материалы"}},
			ExportSheetBalanceHistory: {Title: "История расчётов", Headers: []string{"Преподаватель", "Дата записи (%s)", "Вид", "Сумма", "Начало урока (%s)", "Урок", "Группа", "Посещение", "Причина", "Заметка", "ID записи", "ID отменённой записи"}},
			ExportSheetStudentMarks:   {Title: "Отметки об оплате", Headers: []string{"Преподаватель", "Дата оплаты", "Сумма", "Заметка", "Статус", "Причина отказа", "ID отметки", "ID оплаты"}},
			ExportSheetMessages: {Title: "Сообщения", Headers: []string{
				"Чат", "Отправлено (%s)", "Отправитель", "Текст", "Изменено (%s)", "Ответ на", "Файлы", "Реакции",
			}},
			ExportSheetFiles: {Title: "Файлы", Headers: []string{
				"Путь", "Исходное имя", "Тип", "Размер в байтах", "SHA-256", "Где используется",
			}},
		},
		TutorSheets: map[ExportSheet]ExportSheetText{
			ExportSheetStudents: {Title: "Ученики", Headers: []string{
				"Имя в карточке", "Состояние", "Почта в карточке", "Почта стёрта", "Имя аккаунта", "Почта аккаунта", "Группы", "Заметки",
				"Приглашение", "Приглашение действует до (%s)", "Связан (%s)", "Завершено (%s)", "Кем завершено", "Создана (%s)",
			}},
			ExportSheetGroups:       {Title: "Группы", Headers: []string{"Группа", "Цвет", "В архиве с (%s)", "Участники"}},
			ExportSheetGroupMembers: {Title: "Участники групп", Headers: []string{"Группа", "Имя в карточке", "Имя аккаунта", "Добавлен (%s)"}},
			ExportSheetLessons: {Title: "Уроки", Headers: []string{
				"Название", "Начало (%s)", "Конец (%s)", "Статус", "Состоялся", "Часовой пояс урока", "Участники", "Состав", "Описание",
				"Отменён (%s)", "Серия", "Материалы", "Заметки и план",
			}},
			ExportSheetSeries: {Title: "Серии", Headers: []string{
				"Серия", "Дни недели", "Начало", "Длительность в минутах", "Часовой пояс", "Первая дата", "Последняя дата", "Количество", "Интервал в неделях",
			}},
			ExportSheetIssues: {Title: "Выданные задания", Headers: []string{
				"Название", "Кому", "Статус", "Показ ответов", "Срок (%s)", "Выдано (%s)", "Отозвано (%s)", "Максимум баллов", "Материалы",
			}},
			ExportSheetSubmissions: {Title: "Работы", Headers: []string{
				"Задание", "Ученик", "Статус", "С опозданием", "Выдано до восстановления", "Сдано (%s)", "Проверено (%s)", "Автоматические баллы",
				"Итоговые баллы", "Максимум баллов", "Процент",
			}},
			ExportSheetAnswers: {Title: "Ответы", Headers: []string{
				"Задание", "Ученик", "Вопрос", "Ответ", "Выбранные варианты", "Файлы", "Автоматические баллы", "Принимаемые ответы",
			}},
			ExportSheetReviews: {Title: "Проверки", Headers: []string{
				"Задание", "Ученик", "Опубликовано (%s)", "Отзыв", "Вопрос", "Баллы", "Комментарий", "Исправленные файлы",
			}},
			ExportSheetLibrary: {Title: "Библиотека", Headers: []string{
				"Вид", "Название", "Папка", "Имя файла", "Файл", "Вопросов", "Максимум баллов", "Изменено (%s)",
			}},
			ExportSheetBankTasks: {Title: "Задачи банка", Headers: []string{
				"Название", "Папка", "Предмет", "Экзамен", "Раздел", "Тема", "Часть", "Номер", "Блоков", "Источники",
			}},
			ExportSheetBasket: {Title: "Подборка", Headers: []string{
				"Позиция", "Банк", "Название", "Предмет", "Раздел", "Тема", "Источник",
			}},
			ExportSheetProgram:  {Title: "Уроки программ", Headers: []string{"Программа", "Идентификатор урока", "Позиция", "Название", "Содержание", "Материалы"}},
			ExportSheetLedger:   {Title: "Журнал расчётов", Headers: []string{"Дата записи (%s)", "Ученик", "Вид счёта", "Вид записи", "Сумма", "Начало урока (%s)", "Урок", "ID участника", "Причина", "Заметка", "Заметка видна ученику", "ID записи", "ID счёта", "ID отменённой записи", "ID переноса"}},
			ExportSheetPayments: {Title: "Оплаты", Headers: []string{"Источник", "Ученик (оплата)", "ID оплаты", "ID исходной отметки", "Дата оплаты", "Сумма оплаты", "Заметка преподавателя", "Ученик (отметка)", "ID отметки", "Дата в отметке", "Сумма в отметке", "Заметка ученика", "Статус", "Причина отказа", "ID связанной оплаты"}},
			ExportSheetRecords:  {Title: "Доходы и расходы", Headers: []string{"Вид", "Дата", "Сумма", "Категория", "Заметка"}},
			ExportSheetReports:  {Title: "Отчёт за месяц", Headers: []string{"Месяц", "Начислено", "Получено", "Корректировки вверх", "Корректировки вниз", "Прочие доходы", "Расходы", "Итого", "Проведено", "Отменено", "Минуты", "Прогноз", "Уроков в прогнозе", "Без цены", "Ожидают начисления"}},
			ExportSheetMessages: {Title: "Сообщения", Headers: []string{
				"Чат", "Отправлено (%s)", "Отправитель", "Текст", "Изменено (%s)", "Ответ на", "Файлы", "Реакции",
			}},
			ExportSheetFiles: {Title: "Файлы", Headers: []string{
				"Путь", "Исходное имя", "Тип", "Размер в байтах", "SHA-256", "Где используется",
			}},
		},
		Labels: map[domain.LabelKind]string{
			domain.LabelIndividual: "Индивидуальный урок", domain.LabelGroup: "Групповой урок", domain.LabelRemovedStudent: "Удалённый ученик",
			domain.LabelFormerStudent: "Бывший ученик", domain.LabelDeletedAccount: "Удалённый аккаунт", domain.LabelDeletedUser: "Удалённый пользователь",
		},
		You: "Вы", MessageRemoved: "Сообщение удалено", NotAvailable: "недоступно", Yes: "Да", No: "Нет",
	},
}

func ExportTextFor(language domain.Language) (ExportText, bool) {
	text, found := exportTexts[language]
	return text, found
}

var exportRequestedTexts = map[domain.Language]EmailText{
	domain.LanguageEnglish: {
		Subject: "An export of your OVC data was requested",
		Lines: []string{
			"An export of all your OVC data was requested on %s.",
			"When it is ready, you can download it in Settings, under My data, for 3 days.",
		},
		Action: "Open My data",
		Note:   "If you did not request it, delete the export in My data and change your password at once.",
	},
	domain.LanguageRussian: {
		Subject: "Запрошена выгрузка ваших данных из OVC",
		Lines: []string{
			"%s была запрошена выгрузка всех ваших данных из OVC.",
			"Когда она будет готова, её можно будет скачать в настройках, в разделе «Мои данные», в течение 3 дней.",
		},
		Action: "Открыть «Мои данные»",
		Note:   "Если вы её не запрашивали, сразу удалите выгрузку в разделе «Мои данные» и смените пароль.",
	},
}

func ExportRequestedText(language domain.Language) (EmailText, bool) {
	text, found := exportRequestedTexts[language]
	return text, found
}
