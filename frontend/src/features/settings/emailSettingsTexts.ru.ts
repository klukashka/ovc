import type { EmailSettingsTexts } from './emailSettingsTexts.ts';

export const emailSettingsTexts: EmailSettingsTexts = {
  heading: 'Необязательные письма',
  required:
    'Обязательные письма отключить нельзя: подтверждение адреса, сброс пароля, приглашения, завершение совместных занятий и удаление аккаунта репетитора.',
  saveFailed: 'Настройка «{group}» не сохранена.',
  retry: 'Повторить',
  money: 'Деньги',
  studentLowBalance: 'Когда ваш баланс у репетитора опускается ниже порога.',
  notSending: 'Пока не отправляется',
  groups: {
    lesson_reminders: 'Напоминания об уроках',
    lesson_changes: 'Изменения в расписании',
    homework: 'Новые задания',
    results: 'Проверенные работы',
    submissions: 'Сданные работы',
    message_digest: 'Непрочитанные сообщения',
    low_balance: 'Низкий баланс',
    payment_marks: 'Отметки об оплате',
    morning_summary: 'Утренняя сводка',
  },
  hints: {
    lesson_reminders: 'Перед началом каждого урока.',
    lesson_changes: 'Когда урок переносят или отменяют.',
    homework: 'Когда репетитор выдаёт задание.',
    results: 'Когда репетитор проверил вашу работу.',
    submissions: 'Когда ученик сдаёт работу.',
    message_digest: 'Сводка сообщений, которые вы не прочитали.',
    low_balance: 'Когда баланс ученика опускается ниже порога.',
    payment_marks: 'Когда ученик отмечает оплату.',
    morning_summary: 'Каждый день около 8:00: уроки на сегодня и сколько учеников ниже порога.',
  },
};
