import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider, useSearchParams } from 'react-router';
import { afterEach, expect, test } from 'vitest';
import { Page } from '../../components/ui/Page.tsx';
import type { components } from '../../lib/api/schema.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { ReceiptFilename } from '../finance/shared/ReceiptField.tsx';
import { HistoryList, historyRows } from './PaymentHistory.tsx';
import { paymentsTexts as english } from './payments.en.ts';
import { paymentsTexts } from './payments.ru.ts';

afterEach(cleanup);

const receipt = {
  attachment_id: 'picture',
  address: '/api/v1/attachments/picture?ref=payment_mark',
  expires_at: '2026-12-06T10:10:00Z',
};
const mark: components['schemas']['PaymentMark'] = {
  id: 'mark',
  amount: 150000,
  state: 'pending',
  paid_on: '2026-12-04',
  created_at: '2026-12-06T10:00:00Z',
  decided_at: null,
  note: '<b>comment</b>',
  reject_reason: null,
  payment_entry_id: null,
  receipt,
};
const payment: components['schemas']['StudentFinanceEntry'] = {
  id: 'entry',
  amount: 240000,
  created_at: '2026-12-05T10:00:00Z',
  kind: 'payment',
  group: null,
  lesson_title: null,
  price: null,
  attendance: null,
  reason: null,
  starts_at: null,
  note: null,
  mark_id: null,
  reversed_entry_id: null,
  receipt: null,
};
const first: components['schemas']['StudentFinance'] = {
  balance: 240000,
  relationship_id: 'pair',
  next_cursor: 'next',
  entries: [payment],
  marks: [
    mark,
    { ...mark, id: 'old', created_at: '2026-12-03T10:00:00Z' },
    { ...mark, id: 'confirmed', state: 'confirmed', payment_entry_id: payment.id, receipt: null },
  ],
};

test('payments stop at the loaded ledger boundary, omit confirmed marks and merge repeated mark lists only once', () => {
  const last = {
    ...first,
    next_cursor: null,
    entries: [{ ...payment, id: 'older', created_at: '2026-12-04T10:00:00Z' }],
  };

  const partial = historyRows([first], 'payments');
  const complete = historyRows([first, last], 'payments');

  expect(partial.map((row) => row.id)).toEqual(['mark', 'entry']);
  expect(complete.map((row) => row.id)).toEqual(['mark', 'entry', 'older', 'old']);
});

test('a page of charges still advances the payment boundary with sub-millisecond precision', () => {
  const page = {
    ...first,
    entries: [{ ...payment, kind: 'charge' as const, created_at: '2026-12-06T10:00:00.000005Z' }],
    marks: [mark, { ...mark, id: 'newer', created_at: '2026-12-06T10:00:00.000006Z' }],
  };

  const rows = historyRows([page], 'payments');

  expect(rows.map((row) => row.id)).toEqual(['newer']);
});

async function historyView(rows: ReturnType<typeof historyRows>): Promise<ReturnType<typeof createMemoryRouter>> {
  const i18n = await createI18n('ru');
  i18n.addResourceBundle('ru', 'translation', { payments: paymentsTexts }, true, true);
  return createMemoryRouter([
    {
      path: '/',
      element: (
        <I18nextProvider i18n={i18n}>
          <Page headingText="<b>tutor</b>">
            <ReceiptFilename name="<b>receipt</b>.png" />
            <HistoryList
              rows={rows}
              onRemove={() => {
                throw new Error('Unexpected deletion');
              }}
              language="ru"
              timezone="Europe/Moscow"
            />
          </Page>
        </I18nextProvider>
      ),
    },
  ]);
}

test('names, comment and rejection reason stay literal and a rejected mark has no receipt or deletion action', async () => {
  const rejected = { ...mark, state: 'rejected' as const, reject_reason: '<b>reason</b>' };
  const router = await historyView([rejected]);

  render(<RouterProvider router={router} />);

  expect(screen.getByRole('heading', { name: '<b>tutor</b>' })).toBeDefined();
  expect(screen.getByText('<b>receipt</b>.png')).toBeDefined();
  expect(screen.getByText('<b>comment</b>')).toBeDefined();
  expect(screen.getByText('<b>reason</b>')).toBeDefined();
  expect(document.querySelector('b')).toBeNull();
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.queryByRole('button')).toBeNull();
});

test('a pending mark and its replacement payment each use only their own minted receipt link', async () => {
  const paymentAddress = '/api/v1/attachments/other?ref=ledger_entry';
  const router = await historyView([mark, { ...payment, receipt: { ...receipt, address: paymentAddress } }]);

  render(<RouterProvider router={router} />);

  const links = screen.getAllByRole('link', { name: 'Чек' });
  expect(links.map((link) => link.getAttribute('href'))).toEqual([receipt.address, paymentAddress]);
  for (const link of links) {
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  }
  expect(screen.getAllByRole('button', { name: 'Удалить отметку…' })).toHaveLength(1);
});

test('lessons link a reversal to its charge, keep the title literal and hide group reasons', async () => {
  const page: components['schemas']['StudentFinance'] = {
    ...first,
    entries: [
      { ...payment, kind: 'reversal', id: 'undo', reversed_entry_id: 'lesson' },
      { ...payment, kind: 'charge', id: 'lesson', lesson_title: '<b>title</b>', group: true, reason: 'illness' },
      payment,
    ],
  };
  const router = await historyView(historyRows([page], 'lessons'));

  render(<RouterProvider router={router} />);

  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  expect(screen.getByRole('link', { name: 'К исходной записи' }).getAttribute('href')).toBe('#history-lesson');
  expect(screen.getByText('<b>title</b>')).toBeDefined();
  expect(screen.queryByText('Болезнь')).toBeNull();
  expect(screen.queryByText('Ожидает подтверждения')).toBeNull();
});

test('a reversed payment opens its original on Payments without dropping the period and takes focus', async () => {
  const i18n = await createI18n('ru');
  i18n.addResourceBundle('ru', 'translation', { payments: paymentsTexts }, true, true);
  const page: components['schemas']['StudentFinance'] = {
    ...first,
    entries: [{ ...payment, id: 'undo', kind: 'reversal', reversed_entry_id: payment.id }, payment],
  };
  function History(): React.JSX.Element {
    const [params] = useSearchParams();
    const tab = params.get('tab') === 'payments' ? 'payments' : 'lessons';
    return (
      <HistoryList
        rows={historyRows([page], tab)}
        language="ru"
        timezone="Europe/Moscow"
        onRemove={() => {
          throw new Error('Unexpected deletion');
        }}
      />
    );
  }
  const router = createMemoryRouter([{ path: '/', element: <History /> }], {
    initialEntries: ['/?range=90&tab=lessons'],
  });
  render(
    <I18nextProvider i18n={i18n}>
      <RouterProvider router={router} />
    </I18nextProvider>,
  );

  fireEvent.click(screen.getByRole('link', { name: 'К исходной записи' }));

  await waitFor(() => {
    expect(document.activeElement?.id).toBe('history-entry');
  });
  expect(router.state.location.search).toBe('?range=90&tab=payments');
});

test('both student payment catalogues have matching keys and render the variable labels', async () => {
  const i18n = await createI18n('ru');
  i18n.addResourceBundle('ru', 'translation', { payments: paymentsTexts }, true, true);
  i18n.addResourceBundle('en', 'translation', { payments: english }, true, true);

  const outputs = ['ru', 'en'].map((lng) => [
    i18n.t('payments.days', { lng, days: 90 }),
    i18n.t('payments.shown', { lng, total: 2 }),
  ]);

  expect(Object.keys(english).sort()).toEqual(Object.keys(paymentsTexts).sort());
  expect(Object.keys(english.mark).sort()).toEqual(Object.keys(paymentsTexts.mark).sort());
  expect(outputs).toEqual([
    ['90 дней', 'Показано: 2'],
    ['90 days', 'Shown: 2'],
  ]);
});
