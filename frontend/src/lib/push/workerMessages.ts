const kinds = [
  'lesson.reminder_24h',
  'lesson.reminder_1h',
  'lesson.moved',
  'lesson.cancelled',
  'lesson.series_changed',
] as const;

type PushKind = (typeof kinds)[number];
export type PushLanguage = 'en' | 'ru';

interface PushMessage {
  readonly k: PushKind;
  readonly id: string;
}

const maximumMessageLength = 256;
const lessonIdentifier = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const workerMessages = {
  ru: {
    reminder: 'Напоминание об уроке от OVC',
    schedule: 'Изменение в расписании от OVC',
    fallback: 'Уведомление от OVC',
  },
  en: {
    reminder: 'A lesson reminder from OVC',
    schedule: 'A schedule update from OVC',
    fallback: 'A notification from OVC',
  },
} as const;

function isPushKind(value: unknown): value is PushKind {
  return kinds.some((kind) => value === kind);
}

function isPushMessage(value: unknown): value is PushMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.keys(value).length === 2 &&
    Object.hasOwn(value, 'k') &&
    Object.hasOwn(value, 'id') &&
    'k' in value &&
    'id' in value &&
    isPushKind(value.k) &&
    typeof value.id === 'string' &&
    value.id.length === 36 &&
    lessonIdentifier.test(value.id)
  );
}

export function parsePushMessage(text: string | undefined): PushMessage | null {
  if (text === undefined || text.length > maximumMessageLength) {
    return null;
  }
  try {
    const value: unknown = JSON.parse(text);
    return isPushMessage(value) ? value : null;
  } catch {
    return null;
  }
}

export function pushLanguage(scriptUrl: string, browserLanguage: string): PushLanguage {
  const requested = new URL(scriptUrl).searchParams.get('lang');
  if (requested === 'en' || requested === 'ru') {
    return requested;
  }
  return browserLanguage.toLowerCase().split('-')[0] === 'ru' ? 'ru' : 'en';
}

export function pushNotification(
  message: PushMessage | null,
  language: PushLanguage,
): { readonly title: string; readonly options: NotificationOptions } {
  const text = workerMessages[language];
  if (message === null) {
    return { title: text.fallback, options: {} };
  }
  const reminder = message.k === 'lesson.reminder_24h' || message.k === 'lesson.reminder_1h';
  return {
    title: reminder ? text.reminder : text.schedule,
    options: { tag: `${message.k}:${message.id}`, data: { k: message.k, id: message.id } },
  };
}

export function pushClickPath(data: unknown): string {
  return isPushMessage(data) ? `/lessons/${data.id}` : '/';
}
