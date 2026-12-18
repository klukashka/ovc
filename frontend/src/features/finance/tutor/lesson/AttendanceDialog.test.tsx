import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { type ReactElement, useRef } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, test } from 'vitest';

import { useAction } from '../../../../components/ui/action.ts';
import { ApiClientContext, createApiClient } from '../../../../lib/api/client.ts';
import { createI18n } from '../../../../lib/i18n/i18n.ts';
import type { Participant } from './api.ts';
import { AttendanceForm } from './AttendanceDialog.tsx';
import type { AttendanceWrite } from './attendance.ts';
import { lessonTexts } from './texts.ru.ts';

const participant: Participant = {
  relationship_id: 'participant',
  mark: 'absent_charged',
  reason: 'illness',
  joined_video: true,
  display_name: '<b>x</b>',
  handled: false,
  handled_price: null,
  handled_free: false,
  charge_entry_id: null,
};

function Form({ held }: { readonly held: readonly AttendanceWrite[] }): ReactElement {
  const focus = useRef<HTMLElement>(null);
  const action = useAction();
  return (
    <AttendanceForm
      lessonId="lesson"
      initialFocus={focus}
      rows={[participant]}
      held={held}
      onHold={() => undefined}
      action={action}
      onFinish={() => undefined}
      onClose={() => undefined}
    />
  );
}

async function provider(held: readonly AttendanceWrite[]): Promise<ReactElement> {
  const i18n = await createI18n('ru');
  i18n.addResourceBundle('ru', 'translation', { lessonFinance: lessonTexts }, true, true);
  return (
    <QueryClientProvider client={new QueryClient()}>
      <ApiClientContext value={createApiClient('https://ovc.example', fetch)}>
        <I18nextProvider i18n={i18n}>
          <Form held={held} />
        </I18nextProvider>
      </ApiClientContext>
    </QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
});

describe('attendance form', () => {
  test('displays a literal participant label and focuses the existing mark', async () => {
    const form = await provider([]);

    render(form);

    expect(screen.getByRole('group', { name: '<b>x</b>' })).toBeDefined();
    expect(document.querySelector('b')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Не был, с оплатой' }));
  });
  test('reopening an uncertain write focuses retry and shows the held reason even if the read is older', async () => {
    const form = await provider([
      { id: participant.relationship_id, key: 'held', body: { mark: 'absent_free', reason: 'holiday' } },
    ]);

    render(form);

    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Повторить' }));
    expect(screen.getByRole('radio', { name: 'Не был, без оплаты' })).toHaveProperty('checked', true);
    expect(screen.getByRole('combobox')).toHaveProperty('value', 'holiday');
    expect(screen.getByRole('combobox').matches(':disabled')).toBe(true);
  });
});
