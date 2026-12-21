package core

import "ovc/backend/internal/domain"

type FinanceEmailText struct {
	Category        string
	Subject         string
	Intro           string
	Person          string
	FormerStudent   string
	Action          string
	Note            string
	Unsubscribe     string
	UnsubscribeNote string
}

var tutorBalanceCatalogue = map[domain.Language]FinanceEmailText{
	domain.LanguageRussian: {
		Category: "Деньги", Subject: "Низкий баланс", Intro: "Баланс ученика опустился ниже порога.",
		Person: "Ученик", FormerStudent: "Бывший ученик", Action: "Открыть финансы ученика",
		Note:        "Подробности доступны в карточке ученика.",
		Unsubscribe: "Отключить эти письма", UnsubscribeNote: "В настройках OVC включены письма о низком балансе.",
	},
	domain.LanguageEnglish: {
		Category: "Finances", Subject: "Low balance", Intro: "A student's balance has fallen below the threshold.",
		Person: "Student", FormerStudent: "Former student", Action: "Open student finances",
		Note:        "You can find the details on the student's card.",
		Unsubscribe: "Turn off these emails", UnsubscribeNote: "Low balance emails are turned on in your OVC settings.",
	},
}

var studentBalanceCatalogue = map[domain.Language]FinanceEmailText{
	domain.LanguageRussian: {
		Category: "Деньги", Subject: "Низкий баланс", Intro: "Ваш баланс у репетитора опустился ниже порога.",
		Person: "Репетитор", Action: "Открыть мои платежи", Note: "История платежей доступна в OVC.",
		Unsubscribe: "Отключить эти письма", UnsubscribeNote: "В настройках OVC включены письма о низком балансе.",
	},
	domain.LanguageEnglish: {
		Category: "Finances", Subject: "Low balance", Intro: "Your balance with your tutor has fallen below the threshold.",
		Person: "Tutor", Action: "Open my payments", Note: "You can view your payment history in OVC.",
		Unsubscribe: "Turn off these emails", UnsubscribeNote: "Low balance emails are turned on in your OVC settings.",
	},
}

var paymentMarkedCatalogue = map[domain.Language]FinanceEmailText{
	domain.LanguageRussian: {
		Category: "Деньги", Subject: "Отметка об оплате", Intro: "Новая отметка об оплате",
		Person: "Ученик", Action: "Проверить отметку", Note: "Подтвердите или отклоните отметку в карточке ученика.",
		Unsubscribe: "Отключить эти письма", UnsubscribeNote: "В настройках OVC включены письма об отметках об оплате.",
	},
	domain.LanguageEnglish: {
		Category: "Finances", Subject: "Payment marked", Intro: "A student marked a payment",
		Person: "Student", Action: "Review payment", Note: "Confirm or reject the payment on the student's card.",
		Unsubscribe: "Turn off these emails", UnsubscribeNote: "Payment mark emails are turned on in your OVC settings.",
	},
}

func LowBalanceText(language domain.Language, forTutor bool) (FinanceEmailText, bool) {
	catalogue := studentBalanceCatalogue
	if forTutor {
		catalogue = tutorBalanceCatalogue
	}
	text, found := catalogue[language]
	return text, found
}

func PaymentMarkedText(language domain.Language) (FinanceEmailText, bool) {
	text, found := paymentMarkedCatalogue[language]
	return text, found
}
