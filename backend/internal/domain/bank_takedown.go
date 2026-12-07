package domain

const BankTakedownBatch = 100

const (
	bankTakedownNoticeRussian = "Это задание удалено из банка по требованию правообладателя."
	bankTakedownNoticeEnglish = "This task was removed from the bank at the rights holder's request."
)

type BankTakedownCounts struct {
	Templates     int64
	BankTasks     int64
	BasketEntries int64
	Exports       int64
}

func BankTakedownNotice(language Language) string {
	if language == LanguageRussian {
		return bankTakedownNoticeRussian
	}
	return bankTakedownNoticeEnglish
}

func BankTakedownNoticeBlock(id string, language Language) TemplateBlock {
	text := BankTakedownNotice(language)
	return TemplateBlock{ID: id, Type: BlockInstruction, Text: &text}
}
