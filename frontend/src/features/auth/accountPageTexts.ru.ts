import type { AccountPageTexts } from './accountPageTexts.ts';

export const accountPageTexts: AccountPageTexts = {
  signUp: {
    choiceLabel: 'Кто вы',
    teach: 'Я преподаю',
    teachHint: 'Аккаунт репетитора: ученики, группы, расписание и задания.',
    study: 'Я учусь',
    studyHint: 'По коду или ссылке от своего репетитора.',
    tutorCode: 'Код репетитора',
    tutorCodeHint: 'Получили ссылку от репетитора? Откройте её вместо этого.',
    haveAccount: 'Уже есть аккаунт? Войти',
    submit: 'Зарегистрироваться',
  },
  verifyEmail: {
    confirming: 'Подтверждаем адрес',
    choosePassword: 'Задайте пароль, чтобы подтвердить адрес и войти.',
    submit: 'Подтвердить и войти',
    openLinkAgain: 'Откройте ссылку из письма ещё раз.',
    alreadyConfirmed: 'Адрес уже подтверждён.',
    continue: 'Продолжить',
    signIn: 'Войти',
    retry: 'Попробовать ещё раз',
    switchAccount:
      'Сейчас вы вошли как {email}. Подтверждение выведет вас из этого аккаунта и войдёт в подтверждаемый.',
  },
  forgotPassword: {
    body: 'Укажите email аккаунта, и мы пришлём ссылку для нового пароля.',
    submit: 'Отправить ссылку',
    sent: 'Если аккаунт с адресом {email} существует, мы отправили на него ссылку. Проверьте почту.',
    backToSignIn: 'Вернуться ко входу',
  },
  resetPassword: {
    submit: 'Сохранить пароль',
    done: 'Пароль изменён. Войдите с новым паролем.',
    choiceAfterSignIn: 'После входа выберите, какие прежние связи и запросы оставить.',
    signIn: 'Войти',
    openLinkAgain: 'Откройте ссылку из письма ещё раз.',
    requestAgain: 'Запросить новую ссылку',
    requestAgainShort: 'Запросить',
  },
};
