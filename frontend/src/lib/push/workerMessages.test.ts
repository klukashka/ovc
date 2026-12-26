import { expect, test } from 'vitest';

import { parsePushMessage, pushClickPath, pushLanguage, pushNotification } from './workerMessages.ts';

const lessonId = '01234567-89ab-4cde-8fab-0123456789ab';

const cases = [
  ['lesson.reminder_24h', 'Напоминание об уроке от OVC', 'A lesson reminder from OVC'],
  ['lesson.reminder_1h', 'Напоминание об уроке от OVC', 'A lesson reminder from OVC'],
  ['lesson.moved', 'Изменение в расписании от OVC', 'A schedule update from OVC'],
  ['lesson.cancelled', 'Изменение в расписании от OVC', 'A schedule update from OVC'],
  ['lesson.series_changed', 'Изменение в расписании от OVC', 'A schedule update from OVC'],
] as const;

test.each(cases)('shows fixed local text and opens the lesson for %s', (kind, russian, english): void => {
  const data = { k: kind, id: lessonId };

  const message = parsePushMessage(JSON.stringify(data));
  const shownRussian = pushNotification(message, 'ru');
  const shownEnglish = pushNotification(message, 'en');
  const path = pushClickPath(message);

  expect(shownRussian).toEqual({ title: russian, options: { tag: `${kind}:${lessonId}`, data } });
  expect(shownEnglish).toEqual({ title: english, options: { tag: `${kind}:${lessonId}`, data } });
  expect(path).toBe(`/lessons/${lessonId}`);
});

const invalidMessages = [
  { label: 'missing data', text: undefined },
  { label: 'malformed JSON', text: '{' },
  { label: 'a non-object payload', text: '[]' },
  { label: 'an unknown kind', text: JSON.stringify({ k: 'chat.message', id: lessonId }) },
  { label: 'an invalid identifier', text: JSON.stringify({ k: 'lesson.moved', id: `${lessonId}\n` }) },
  { label: 'an external identifier', text: JSON.stringify({ k: 'lesson.moved', id: '//example.test' }) },
  { label: 'an extra field', text: JSON.stringify({ k: 'lesson.moved', id: lessonId, body: 'Private' }) },
  { label: 'an oversized body', text: JSON.stringify({ k: 'lesson.moved', id: lessonId }).padEnd(257) },
];

test.each(invalidMessages)('shows the generic notification for $label', ({ text }): void => {
  const russianFallback = 'Уведомление от OVC';

  const message = parsePushMessage(text);
  const shownRussian = pushNotification(message, 'ru');
  const shownEnglish = pushNotification(message, 'en');

  expect(message).toBeNull();
  expect(shownRussian).toEqual({ title: russianFallback, options: {} });
  expect(shownEnglish).toEqual({ title: 'A notification from OVC', options: {} });
});

test('an external location in click data opens the start page', (): void => {
  const value = { k: 'lesson.moved', id: '//example.test' };

  const path = pushClickPath(value);

  expect(path).toBe('/');
});

test.each([
  { query: '?lang=ru', browserLanguage: 'en-US', expected: 'ru' },
  { query: '?lang=en', browserLanguage: 'ru-RU', expected: 'en' },
  { query: '', browserLanguage: 'ru-RU', expected: 'ru' },
  { query: '?lang=other', browserLanguage: 'fr-FR', expected: 'en' },
])('selects the worker language from $query and $browserLanguage', ({ query, browserLanguage, expected }): void => {
  const script = `https://example.test/sw.js${query}`;

  const language = pushLanguage(script, browserLanguage);

  expect(language).toBe(expected);
});
