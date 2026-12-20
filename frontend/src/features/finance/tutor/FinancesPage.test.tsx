import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test } from 'vitest';

import { createI18n } from '../../../lib/i18n/i18n.ts';
import type { Balance } from './api.ts';
import { BalanceRow, Totals } from './FinancesPage.tsx';
import { financeTexts } from './texts.ru.ts';

afterEach(cleanup);

const student: Balance = {
  kind: 'student',
  relationship_id: '00000000-0000-4000-8000-000000000010',
  name: '<b>x</b>',
  state: 'active',
  balance: -240000,
  pending_marks: 2,
  label: null,
  last_payment_date: '2026-11-01',
  default_price: 150050,
};

async function translations(): ReturnType<typeof createI18n> {
  const i18n = await createI18n('ru');
  i18n.addResourceBundle('ru', 'translation', { finance: financeTexts }, true, true);
  return i18n;
}

test.each([true, false])(
  'a student name stays text and only the id enters the card address, phone=%s',
  async (phone) => {
    const i18n = await translations();

    render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <table>
            <tbody>
              <BalanceRow row={student} language="ru" phone={phone} />
            </tbody>
          </table>
        </MemoryRouter>
      </I18nextProvider>,
    );

    expect(screen.getByRole('link', { name: '<b>x</b>' }).getAttribute('href')).toBe(
      '/students/' + student.relationship_id + '?tab=finance',
    );
    expect(screen.getByText('Ждут подтверждения: 2')).toBeDefined();
    expect(document.querySelector('b')).toBeNull();
    expect(screen.getByText('Долг ученика: 2 400 ₽')).toBeDefined();
    expect(screen.getByText(/1 500,50 ₽/u)).toBeDefined();
    expect(screen.getByRole('row').querySelector('time')?.dateTime).toBe('2026-11-01');
    expect(screen.queryAllByRole('cell')).toHaveLength(phone ? 0 : 3);
  },
);

test('a former row ignores a stale name and has no card link', async () => {
  const i18n = await translations();
  const former: Balance = {
    ...student,
    kind: 'former',
    state: null,
    label: 'former_student',
    balance: 120000,
    last_payment_date: null,
    default_price: null,
  };

  render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <table>
          <tbody>
            <BalanceRow row={former} language="ru" phone={false} />
          </tbody>
        </table>
      </MemoryRouter>
    </I18nextProvider>,
  );

  expect(screen.getByText('Ученик удалил аккаунт')).toBeDefined();
  expect(screen.getByText('Предоплата: 1 200 ₽')).toBeDefined();
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.queryByText('Ждут подтверждения: 2')).toBeNull();
  expect(screen.queryByText('<b>x</b>')).toBeNull();
});

test('the summary separates former debts from student debt and prepayments', async () => {
  const i18n = await translations();
  const summary = { debt_total: 1240000, debtor_count: 3, prepaid_total: 120000, former_debt_total: 50000 };

  render(
    <I18nextProvider i18n={i18n}>
      <Totals summary={summary} language="ru" />
    </I18nextProvider>,
  );

  expect(screen.getByText('Долг всего: 12 400 ₽ у 3 учеников')).toBeDefined();
  expect(screen.getByText('Предоплата всего: 1 200 ₽')).toBeDefined();
  expect(screen.getByText('Долг бывших учеников: 500 ₽')).toBeDefined();
});
