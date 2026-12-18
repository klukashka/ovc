import type { LessonPageTexts } from './lessonPageTexts.ts';

export const lessonPageTexts: LessonPageTexts = {
  back: 'К расписанию',
  startingSoon: 'Скоро начало',
  cancelledOn: 'Отменён {date}',
  about: 'Об уроке',
  dateAndTime: 'Дата и время',
  format: 'Формат',
  formatIndividual: 'Индивидуальный',
  formatGroup: 'Групповой',
  student: 'Ученик',
  groupName: 'Группа',
  members: 'Участники',
  tutor: 'Репетитор',
  series: 'Серия',
  seriesCount:
    'Каждую неделю: {weekdays} в {time}, {count, plural, one {всего # урок} few {всего # урока} many {всего # уроков} other {всего # урока}}',
  seriesUntil: 'Каждую неделю: {weekdays} в {time}, до {date}',
  seriesWeekly: 'Каждую неделю: {weekdays} в {time}',
  seriesZone: '{rule} (по времени {city})',
  seriesOffset: '{rule} (по {offset})',
  edit: 'Изменить урок',
  fine: 'Начислить штраф…',
  cancel: 'Отменить урок',
  changed: 'Урок изменён',
  endSeries: 'Завершить эту серию и создать новую',
  actions: 'Действия с уроком',
  cancelledNotice: 'Урок отменён',
  changedMeanwhile: 'Этот урок тем временем изменился. Ниже показано его текущее состояние.',
  room: 'Видеокомната',
  openInNewTab: 'Открыть в новой вкладке',
  embedTrouble: 'Возникли проблемы? Откройте в новой вкладке',
  focusMode: 'Режим фокуса',
  exitFocus: 'Выйти из режима фокуса',
  end: 'Завершить урок',
  endedNotice: 'Урок завершён',
  restartRoom: 'Перезапустить комнату',
  editDialog: {
    title: 'Изменение урока',
    scope: 'Какие уроки изменить',
    scopeThis: 'Этот урок',
    scopeFollowing: 'Этот и следующие уроки',
    save: 'Сохранить',
  },
  cancelDialog: {
    title: 'Отменить урок?',
    scope: 'Какие уроки отменить',
    thisConsequence:
      'Урок будет отменён для всех и останется в истории как отменённый. Ученики получат уведомление. Это нельзя отменить.',
    followingConsequence:
      'Этот и все следующие уроки серии будут отменены, а серия завершится. Каждый затронутый ученик получит одно уведомление. Это нельзя отменить.',
    confirm: 'Отменить урок',
    confirmFollowing: 'Отменить уроки',
  },
  endDialog: {
    title: 'Завершить урок?',
    consequence: 'Комната закроется для всех, и урок завершится. Открыть его снова будет нельзя.',
    confirm: 'Завершить урок',
  },
  restartDialog: {
    title: 'Перезапустить комнату?',
    consequence:
      'Комната закроется для всех, и откроется новая. Всем нужно будет подключиться снова, а прежние ссылки перестанут работать.',
    confirm: 'Перезапустить комнату',
  },
  endSeriesDialog: {
    title: 'Завершить эту серию и создать новую?',
    consequence:
      'Этот и все следующие уроки серии будут отменены, а серия завершится; каждый затронутый ученик получит одно уведомление. Затем откроется новый урок с тем же учеником или группой, временем и днями недели.',
    confirm: 'Завершить серию',
  },
};
