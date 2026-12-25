import type { HomeworkPanelTexts } from './panelTexts.ts';

export const homeworkPanelTexts: HomeworkPanelTexts = {
  noMoreLessons: 'Других уроков сегодня нет',
  localLesson: 'По вашему времени',
  sourceLesson: 'В часовом поясе урока',
  agenda: 'Уроки',
  noLessons: 'На сегодня уроков нет',
  openSchedule: 'Открыть расписание',
  todayAside: 'Дела и приглашения',
  attention: 'В очереди',
  lessonNow: 'Урок сейчас',
  nextLesson: 'Следующий урок',
  minutesLeft:
    '{count, plural, one {Осталась # минута} few {Осталось # минуты} many {Осталось # минут} other {Осталось # минуты}}',
  startsAt: 'Начнётся в {time}',
  startedAt: 'Начался в {time}',
  duration: '{count} мин',
  inviteStudent: 'Код для ученика',
  worksAwaiting:
    '{count, plural, one {{shown} работа ждёт проверки} few {{shown} работы ждут проверки} many {{shown} работ ждут проверки} other {{shown} работы ждут проверки}}',
  unreadChats:
    '{count, plural, one {{shown} непрочитанный чат} few {{shown} непрочитанных чата} many {{shown} непрочитанных чатов} other {{shown} непрочитанного чата}}',
  from: 'от',
  oldest: 'самая давняя — {time}',
  due: 'Срок {day}:',
  lessonsToday:
    '{count, plural, one {сегодня # урок} few {сегодня # урока} many {сегодня # уроков} other {сегодня # урока}}',
  todo: 'Нужно сделать',
  nothingToDo: 'Делать нечего',
  nothingToDoSentence: 'Здесь появятся новые задания от ваших репетиторов.',
  start: 'Начать',
  continue: 'Продолжить',
  fix: 'Исправить',
  allHomework: 'Все задания, нужно сделать: {count}',
  noDeadline: 'Без срока',
  submittedProgress: 'Сдали {submitted} из {total}',
  allIssued: 'Все выданные задания',
  allShort: 'Все',
  cue: 'Выдано до восстановления аккаунта',
  recentlyChecked: 'Недавно проверенные',
  nothingChecked: 'Проверенных работ пока нет',
  nothingCheckedSentence: 'Отзыв появится здесь, когда репетитор проверит работу.',
  noNextLessonSentence: 'Здесь появится следующий урок, когда репетитор его запланирует.',
  correctedFile: 'Есть исправленный файл',
  checkedOn: 'Проверено {date}',
  newFeedback: 'Новое',
  newFeedbackName: 'Новый отзыв',
  unconfirmed: {
    heading: 'После подтверждения email',
    withoutLink:
      'Расписание, задания и сообщения появятся здесь после подтверждения email. А пока вы можете ввести код репетитора, посмотреть своих репетиторов и изменить настройки.',
    withLink:
      'Уроки, задания и сообщения репетитора появятся здесь после подтверждения email. А пока вы можете посмотреть репетитора в разделе «Мои репетиторы» и изменить настройки.',
  },
  states: {
    todo: 'Нужно сделать',
    dueSoon: 'Скоро срок',
    overdue: 'Срок прошёл',
    inProgress: 'В работе',
    returned: 'На доработке',
  },
};
