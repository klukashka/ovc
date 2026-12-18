import { expect, test } from 'vitest';
import type { Card, Ledger } from './api.ts';
import { initial, prepare } from './draft.ts';

const inherited: Ledger = {
  id: 'transferred',
  origin: 'merged',
  kind: 'tutor_only',
  balance: 100,
  origin_relationship_id: 'old',
  opened_at: '2026-12-01T00:00:00Z',
};
const card: Card = {
  relationship_id: 'new',
  balance: 100,
  own_private: true,
  student_access: false,
  recipient_name: null,
  recipient_account_id: null,
  recipient_email: null,
  shared_ledger_id: null,
  ledgers: [inherited],
  settings: { default_price: null, low_balance_threshold: null },
};
test.each(['pay', 'correction'] as const)(
  'a %s opens a new private account instead of posting to a transferred one',
  (kind) => {
    const snapshot = { kind, card, entry: null, lessons: [] };
    const draft = initial(snapshot, '2026-12-18');

    const result = prepare(snapshot, { ...draft, amount: '20', note: 'Note' });

    expect(result).toMatchObject({ write: { kind, body: { destination: { kind: 'tutor_only', own_private: true } } } });
  },
);
test.each(['pay', 'correction'] as const)(
  'a %s selects the existing own ledger even when a transferred one comes first',
  (kind) => {
    const own: Ledger = { ...inherited, origin: 'own', origin_relationship_id: 'new', id: 'own', balance: 0 };
    const snapshot = {
      kind,
      card: { ...card, own_private: false, ledgers: [inherited, own] },
      entry: null,
      lessons: [],
    };

    const draft = initial(snapshot, '2026-12-18');

    expect(draft.target).toBe('own');
  },
);
