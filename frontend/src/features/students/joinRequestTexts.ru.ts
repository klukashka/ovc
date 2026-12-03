import type { JoinRequestTexts } from './joinRequestTexts.ts';

export const joinRequestTexts: JoinRequestTexts = {
  title: 'Заявки на занятия',
  newTitle: 'Новые заявки',
  newTitleCount: 'Новые заявки · {count}',
  empty: 'Новых заявок нет.',
  emptyHint: 'Заявки приходят сюда, когда ученик вводит ваш код репетитора.',
  wantsToJoin: 'Хочет заниматься',
  sentOn: 'Отправлена {date}',
  accept: 'Принять',
  acceptNamed: 'Принять: {name}',
  decline: 'Отклонить',
  declineNamed: 'Отклонить: {name}',
  more: 'Другие действия: {name}',
  declineAndBlock: 'Отклонить и заблокировать',
  blockTitle: 'Отклонить и заблокировать: {name}?',
  blockConsequence:
    'Заявка будет отклонена, и следующие заявки этого ученика не будут доходить до вас, пока вы не разблокируете его в настройках занятий. Ученик увидит только, что эта заявка не принята.',
  cancel: 'Отмена',
  accepted: 'Заявка принята. Ученик теперь в разделе «Ученики».',
  declined: 'Заявка отклонена.',
  blocked: 'Заявка отклонена. Заявки этого ученика к вам больше не приходят.',
  changed: 'Эта заявка уже не действует. Список обновлён.',
  showMore: 'Показать ещё',
};
