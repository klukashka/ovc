import type { StudentInvitationTexts } from './invitationTexts.ts';

export const studentInvitationTexts: StudentInvitationTexts = {
  add: {
    title: 'Новый ученик',
    displayName: 'Имя',
    displayNameHint: 'Это имя видите только вы.',
    email: 'Email (необязательно)',
    emailHint: 'Принять приглашение сможет только владелец этого адреса.',
    submit: 'Создать приглашение',
    cancel: 'Отмена',
    openExisting: 'Карточка этого ученика',
    createdTitle: 'Приглашение готово',
    created: 'Скопируйте ссылку или отправьте её по email.',
    createdNoEmail: 'Скопируйте ссылку и отправьте её ученику.',
    done: 'Готово',
    openCard: 'Карточка ученика',
    cardShort: 'Карточка',
  },
  link: {
    link: 'Ссылка-приглашение',
    copy: 'Скопировать ссылку',
    copied: 'Ссылка скопирована.',
    copyFailed: 'Не удалось скопировать. Выделите ссылку и скопируйте её вручную.',
    send: 'Отправить по email',
    sent: 'Отправлено.',
    regenerate: 'Создать новую ссылку',
    regenerated: 'Создана новая ссылка. Старая больше не работает.',
    created: 'Создана новая ссылка-приглашение.',
    validUntil: 'Действует до {date}',
    expired: 'Приглашение истекло',
    revoked: 'Ссылка отозвана после нескольких попыток с другим email',
    emailErased:
      'Почта удалена, потому что приглашение не приняли за 90 дней, и ссылка больше не работает. Укажите почту, чтобы создать новую ссылку.',
    enterEmail: 'Указать почту',
  },
};
