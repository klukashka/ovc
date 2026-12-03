import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createRef } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, expect, test } from 'vitest';

import { ApiError } from '../../lib/api/client.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { fileSize } from './Attachments.tsx';
import { chatTexts } from './texts.en.ts';
import { UploadComposer } from './UploadComposer.tsx';
import type { UploadItem } from './UploadQueue.ts';

afterEach(cleanup);

interface Calls {
  readonly removed: number[];
  readonly retried: number[];
}

function item(changes: Partial<UploadItem>): UploadItem {
  return {
    key: 1,
    name: 'kr.pdf',
    size: 180_000,
    mediaType: 'application/pdf',
    state: 'ready',
    progress: 100,
    uploaded: null,
    error: null,
    ...changes,
  };
}

async function composer(items: readonly UploadItem[], calls: Calls = { removed: [], retried: [] }): Promise<void> {
  const i18n = await createI18n('en');
  render(
    <I18nextProvider i18n={i18n}>
      <UploadComposer
        focusFallback={createRef<HTMLTextAreaElement>()}
        field={<textarea aria-label="Message" />}
        actions={null}
        editing={false}
        items={items}
        texts={chatTexts}
        confirmed
        busy={false}
        unavailable={false}
        reason={undefined}
        choose={() => undefined}
        remove={(key) => {
          calls.removed.push(key);
        }}
        retry={(key) => {
          calls.retried.push(key);
        }}
        language="en"
      />
    </I18nextProvider>,
  );
}

function chip(): HTMLElement {
  return within(screen.getByRole('list', { name: 'Attachments' })).getByRole('listitem');
}

test('the attach button has no background at rest or on hover', async () => {
  await composer([]);

  const attach = screen.getByRole('button', { name: 'Attach files' });

  expect(attach.className.split(' ').filter((name) => name.includes('bg-'))).toEqual([]);
});

test('a ready file shows a chip with its type tile, name, size and a remove button named after it', async () => {
  await composer([item({})]);

  const shown = chip();

  expect(within(shown).getByText('PDF').getAttribute('aria-hidden')).toBe('true');
  expect(within(shown).getByText('kr.pdf')).toBeTruthy();
  expect(shown.textContent).toContain(fileSize(180_000, 'en'));
  expect(within(shown).getByRole('button', { name: 'Remove kr.pdf' })).toBeTruthy();
});

test('an uploading file shows its percentage and its progress', async () => {
  await composer([item({ state: 'uploading', progress: 64 })]);

  const shown = chip();

  expect(shown.textContent).toContain('Uploading… 64%');
  expect(within(shown).getByRole('progressbar', { name: 'kr.pdf' }).getAttribute('value')).toBe('64');
});

test('a chosen image shows a type tile and no img element', async () => {
  await composer([item({ name: 'IMG_2041.jpg', mediaType: 'image/jpeg' })]);

  const shown = chip();

  expect(within(shown).getByText('JPG').getAttribute('aria-hidden')).toBe('true');
  expect(shown.querySelector('img')).toBeNull();
});

test('Retry on a failed chip asks to upload that file again', async () => {
  const calls: Calls = { removed: [], retried: [] };
  await composer(
    [
      item({
        state: 'failed',
        progress: null,
        error: new ApiError(503, { code: 'service_unavailable', message: '', request_id: 'request' }),
      }),
    ],
    calls,
  );
  const retry = screen.getByRole('button', { name: 'Retry kr.pdf' });

  fireEvent.click(retry);

  expect(calls.retried).toEqual([1]);
  expect(calls.removed).toEqual([]);
});
