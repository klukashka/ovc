import { useTranslation } from 'react-i18next';

import { type Language, isLanguage } from '../../lib/i18n/languages.ts';

export interface LobbyTexts {
  readonly heading: string;
  readonly start: string;
  readonly stop: string;
  readonly retry: string;
  readonly requesting: string;
  readonly locality: string;
  readonly room: string;
  readonly otherTab: string;
  readonly optional: string;
  readonly camera: string;
  readonly microphone: string;
  readonly nothing: string;
  readonly cameraChoice: string;
  readonly microphoneChoice: string;
  readonly level: string;
  readonly sound: string;
  readonly soundNote: string;
  readonly active: string;
  readonly stopped: string;
  readonly denied: string;
  readonly noDevice: string;
  readonly busy: string;
  readonly insecure: string;
  readonly unsupported: string;
  readonly failed: string;
  readonly help: string;
  readonly steps: readonly string[];
}

const texts: Readonly<Record<Language, LobbyTexts>> = {
  en: {
    heading: 'Device check',
    start: 'Check devices',
    stop: 'Stop device check',
    retry: 'Check again',
    requesting: 'Waiting for permission…',
    locality: 'Only you can see this video. Audio and video are not recorded or sent anywhere.',
    room: 'The lesson room may ask for camera and microphone access again.',
    otherTab: 'If the lesson is already open in another tab, the check may turn its camera off there.',
    optional: 'You can join the lesson without the check.',
    camera: 'Camera',
    microphone: 'Microphone',
    nothing: 'Choose a camera or microphone to check.',
    cameraChoice: 'Camera to check',
    microphoneChoice: 'Microphone to check',
    level: 'Microphone level',
    sound: 'Test sound',
    soundNote: 'The sound plays through the default output device.',
    active: 'Device check is running',
    stopped: 'Device check stopped',
    denied: 'Camera or microphone access is blocked. Allow access for this site in your browser.',
    noDevice: 'No camera or microphone was found. Connect one or turn its check off.',
    busy: 'The device could not be opened. Close other apps that may be using it.',
    insecure: 'The device check needs a secure connection.',
    unsupported: 'This browser does not support the device check.',
    failed: 'The devices could not be checked. Try again.',
    help: 'How to allow access',
    steps: [
      "Open this site's settings in your browser (the icon left of the address).",
      'Allow camera and microphone access.',
      "If your device's settings block it, allow it for the browser there.",
      'Select "Check again".',
    ],
  },
  ru: {
    heading: 'Проверка устройств',
    start: 'Проверить устройства',
    stop: 'Остановить проверку',
    retry: 'Проверить ещё раз',
    requesting: 'Ожидание разрешения…',
    locality: 'Видео видно только вам. Звук и видео не записываются и никуда не отправляются.',
    room: 'Комната урока может снова попросить доступ к камере и микрофону.',
    otherTab: 'Если урок уже открыт в другой вкладке, проверка может выключить там камеру.',
    optional: 'Подключиться к уроку можно и без проверки.',
    camera: 'Камера',
    microphone: 'Микрофон',
    nothing: 'Выберите камеру или микрофон для проверки.',
    cameraChoice: 'Камера для проверки',
    microphoneChoice: 'Микрофон для проверки',
    level: 'Уровень микрофона',
    sound: 'Проверить звук',
    soundNote: 'Звук играет через устройство вывода по умолчанию.',
    active: 'Проверка устройств идёт',
    stopped: 'Проверка остановлена',
    denied: 'Нет доступа к камере или микрофону. Разрешите доступ для этого сайта в браузере.',
    noDevice: 'Камера или микрофон не найдены. Подключите устройство или выключите его проверку.',
    busy: 'Не удалось открыть устройство. Закройте другие приложения, которые могут его использовать.',
    insecure: 'Проверка устройств работает только по защищённому соединению.',
    unsupported: 'Этот браузер не поддерживает проверку устройств.',
    failed: 'Не удалось проверить устройства. Попробуйте ещё раз.',
    help: 'Как разрешить доступ',
    steps: [
      'Откройте настройки этого сайта в браузере (значок слева от адреса).',
      'Разрешите доступ к камере и микрофону.',
      'Если доступ закрыт в настройках устройства, разрешите его браузеру там.',
      'Нажмите «Проверить ещё раз».',
    ],
  },
};

export function useLobbyTexts(): LobbyTexts {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  if (!isLanguage(language)) throw new Error('Unsupported language for the device check');
  return texts[language];
}
