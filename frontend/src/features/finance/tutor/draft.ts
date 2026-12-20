import type { components } from '../../../lib/api/schema.ts';
import { moneyInput, parseMoney } from '../shared/money.ts';
import type { Card, Entry, Fine, Ledger, Write } from './api.ts';

export type Kind = Write['kind'];
export interface Snapshot {
  readonly kind: Kind;
  readonly card: Card | null;
  readonly entry: Entry | null;
  readonly lessons: readonly Fine[];
}
export interface Draft {
  amount: string;
  threshold: string;
  note: string;
  visible: boolean;
  date: string;
  direction: 'up' | 'down';
  target: string;
  reason: components['schemas']['FineChange']['reason'];
}
export interface Request {
  readonly write: Write;
  readonly id: string;
  readonly key: string;
}
export interface Hold {
  readonly snapshot: Snapshot;
  readonly draft: Draft;
  readonly request: Request;
  readonly receipt?: { readonly uploadId: string; readonly filename: string };
}
export function options(card: Card, carry: boolean): Ledger[] {
  return [...card.ledgers]
    .filter((l) =>
      carry
        ? l.kind === 'tutor_only' && l.balance !== 0
        : l.kind === 'tutor_only' || card.recipient_account_id !== null,
    )
    .sort((a, b) => Number(b.kind === 'shared') - Number(a.kind === 'shared'));
}
export function fineKey(l: Fine): string {
  return l.lesson_id + ':' + l.relationship_id;
}
export function initial(snapshot: Snapshot, date: string): Draft {
  const { kind, card, lessons } = snapshot;
  const fine = lessons.find((l) => l.fine_amount === null);
  return {
    amount: moneyInput(kind === 'settings' ? (card?.settings.default_price ?? null) : (fine?.price ?? null)),
    threshold: moneyInput(card?.settings.low_balance_threshold ?? null),
    note: '',
    visible: false,
    date,
    direction: 'down',
    target:
      card === null
        ? fine === undefined
          ? ''
          : fineKey(fine)
        : (options(card, kind === 'carry').find((l) => kind === 'carry' || l.kind === 'shared' || l.origin === 'own')
            ?.id ?? ''),
    reason: 'tutor',
  };
}
type Failure = 'amount' | 'date' | 'threshold' | 'note' | 'target';
export function prepare(snapshot: Snapshot, d: Draft): Request | Failure {
  const { card, entry, kind, lessons } = snapshot;
  const amount = parseMoney(d.amount);
  const key = crypto.randomUUID();
  const note = d.note.trim();
  if (kind === 'penalty') {
    const fine = lessons.find((l) => fineKey(l) === d.target && l.fine_amount === null);
    if (fine === undefined) return 'target';
    if (amount === null) return 'amount';
    return {
      key,
      id: fine.lesson_id,
      write: {
        kind,
        body: { participant_relationship_id: fine.relationship_id, amount, reason: d.reason, note: note || null },
      },
    };
  }
  if (card === null) return 'target';
  const id = card.relationship_id;
  const ledger = card.ledgers.find((l) => l.id === d.target);
  const shared = card.shared_ledger_id;
  const recipient = card.recipient_account_id;
  switch (kind) {
    case 'settings': {
      const threshold = parseMoney(d.threshold, true);
      if (amount === null && d.amount.trim() !== '') return 'amount';
      if (threshold === null && d.threshold.trim() !== '') return 'threshold';
      return {
        key,
        id,
        write: {
          kind,
          body: {
            default_price: amount,
            low_balance_threshold: threshold,
            expected_default_price: card.settings.default_price,
            expected_low_balance_threshold: card.settings.low_balance_threshold,
          },
        },
      };
    }
    case 'pay':
    case 'correction': {
      if (amount === null) return 'amount';
      if (ledger === undefined && (!card.own_private || d.target !== '')) return 'target';
      const destination = {
        kind: ledger?.kind ?? 'tutor_only',
        ...(ledger === undefined ? { own_private: true } : { ledger_id: ledger.id }),
        recipient_account_id: ledger?.kind === 'shared' ? recipient : null,
        shared_ledger_id: shared,
        student_access: card.student_access,
      };
      if (kind === 'pay') {
        if (!d.date) return 'date';
        return { id, key, write: { kind, body: { amount, payment_date: d.date, note: note || null, destination } } };
      }
      if (!note) return 'note';
      return {
        id,
        key,
        write: {
          kind,
          body: {
            amount,
            note,
            direction: d.direction,
            note_visible: ledger?.kind === 'shared' && d.visible,
            destination,
          },
        },
      };
    }
    case 'reverse':
      return entry === null ? 'target' : { id: entry.id, key, write: { kind, body: {} } };
    case 'carry':
    case 'undo': {
      if (shared === null || recipient === null) return 'target';
      const link = { shared_ledger_id: shared, recipient_account_id: recipient };
      if (kind === 'carry')
        return ledger?.kind !== 'tutor_only'
          ? 'target'
          : {
              id,
              key,
              write: { kind, body: { ...link, source_ledger_id: ledger.id, expected_balance: ledger.balance } },
            };
      const account = card.ledgers.find((l) => l.id === shared);
      return account === undefined || entry?.transfer_id == null
        ? 'target'
        : { id: entry.transfer_id, key, write: { kind, body: { ...link, expected_balance: account.balance } } };
    }
  }
}
