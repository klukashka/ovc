import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, test } from 'vitest';

import { SchedulerContext } from '../../app/clock.ts';
import { MediaQueriesContext, fixedMediaQueries } from '../../app/context.ts';
import { manualScheduler } from '../../lib/api/fakeTransport.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { EmblemSlot } from './EmblemSlot.tsx';
import { emblemBox } from './emblemBox.ts';

afterEach(() => {
  cleanup();
});

describe('the emblem slot', (): void => {
  test('shows the OVC wordmark in the emblem box until the emblem loads, then the emblem', async (): Promise<void> => {
    const i18n = await createI18n('en');

    render(
      <I18nextProvider i18n={i18n}>
        <SchedulerContext value={manualScheduler()}>
          <MediaQueriesContext value={fixedMediaQueries([])}>
            <EmblemSlot unread={null} className="font-serif text-heading" />
          </MediaQueriesContext>
        </SchedulerContext>
      </I18nextProvider>,
    );

    const wordmark = screen.getByText('OVC');
    expect(wordmark.hasAttribute('data-emblem-wordmark')).toBe(true);
    expect(wordmark.className).toBe('font-serif text-heading');
    expect([wordmark.style.width, wordmark.style.height, wordmark.style.lineHeight]).toEqual([
      emblemBox.width,
      emblemBox.height,
      emblemBox.height,
    ]);
    const emblem = await screen.findByRole('img', { name: 'OVC' });
    expect([emblem.getAttribute('width'), emblem.getAttribute('height'), emblem.getAttribute('class')]).toEqual([
      emblemBox.width,
      emblemBox.height,
      'font-serif text-heading',
    ]);
    expect(screen.queryByText('OVC', { selector: '[data-emblem-wordmark]' })).toBeNull();
  });
});
