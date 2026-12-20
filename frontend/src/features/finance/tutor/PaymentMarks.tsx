import { useQuery } from '@tanstack/react-query';
import { type ReactElement, type RefObject, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCurrentMinute } from '../../../app/clock.ts';
import { linkClass, quietButtonClass } from '../../../components/ui/Form.tsx';
import { apiErrorFrom, useApiClient } from '../../../lib/api/client.ts';
import { tutorFinanceKey } from '../../../lib/api/financeKeys.ts';
import type { components } from '../../../lib/api/schema.ts';
import { useSignedInAccount } from '../../../lib/api/session.ts';
import { formatDate } from '../../../lib/format/dates.ts';
import { formatMoney } from '../shared/money.ts';
import type { Selection } from './MarkAction.tsx';

type Mark = components['schemas']['PaymentMark'];

export function usePaymentMarks(id: string, state: 'pending' | 'rejected'): ReturnType<typeof useQuery<Mark[]>> {
  const client = useApiClient();
  return useQuery({
    queryKey: [...tutorFinanceKey, 'card', id, 'marks', state],
    queryFn: async () => {
      const { data, response, error } = await client.GET('/api/v1/finance/students/{id}/marks', {
        params: { path: { id }, query: { state } },
      });
      if (data === undefined) throw apiErrorFrom(response.status, error);
      return data.marks;
    },
    retry: false,
    refetchInterval: 240000,
    refetchOnWindowFocus: true,
  });
}

function MarkRow({
  mark,
  choose,
}: {
  readonly mark: Mark;
  readonly choose: (selection: Selection) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { language } = useSignedInAccount();
  const approve = useRef<HTMLButtonElement>(null);
  const reject = useRef<HTMLButtonElement>(null);
  return (
    <li className="grid min-w-0 gap-2 border-t border-border py-3">
      <div className="flex flex-wrap items-baseline gap-3">
        <time dateTime={mark.paid_on}>{formatDate(mark.paid_on, language, 'UTC')}</time>
        <span className="text-strong tabular">{formatMoney(mark.amount, language)}</span>
        {mark.state === 'pending' && mark.receipt !== null ? (
          <a className={linkClass + ' min-w-11'} href={mark.receipt.address} target="_blank" rel="noopener noreferrer">
            {t('finance.receipt')}
          </a>
        ) : null}
      </div>
      {mark.note ? (
        <p dir="auto" className="whitespace-pre-wrap">
          {mark.note}
        </p>
      ) : null}
      {mark.state === 'pending' ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            ref={approve}
            className={quietButtonClass}
            onClick={() => {
              choose({ kind: 'approve', id: mark.id, amount: mark.amount, opener: approve });
            }}
          >
            {t('finance.confirmMark')}
          </button>
          <button
            type="button"
            ref={reject}
            className={quietButtonClass}
            onClick={() => {
              choose({ kind: 'reject', id: mark.id, amount: mark.amount, opener: reject });
            }}
          >
            {t('finance.rejectMark')}…
          </button>
        </div>
      ) : mark.reject_reason ? (
        <p className="text-text-muted whitespace-pre-wrap">
          {t('finance.reason')}: <bdi dir="auto">{mark.reject_reason}</bdi>
        </p>
      ) : null}
    </li>
  );
}

export function PaymentMarks({
  pending,
  rejected,
  heading,
  choose,
}: {
  readonly pending: readonly Mark[];
  readonly rejected: readonly Mark[];
  readonly heading: RefObject<HTMLHeadingElement | null>;
  readonly choose: (selection: Selection) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const now = useCurrentMinute();
  const recent = rejected.filter(
    (mark) => mark.decided_at !== null && Date.parse(mark.decided_at) > now - 30 * 86400000,
  );
  if (!pending.length && !recent.length) return null;
  const row = (mark: Mark): ReactElement => <MarkRow key={mark.id} mark={mark} choose={choose} />;
  return (
    <section className="grid min-w-0 gap-2">
      <h3 tabIndex={-1} ref={heading} className="text-heading">
        {t('finance.marks')}
      </h3>
      {pending.length > 0 ? <ul>{pending.map(row)}</ul> : null}
      {recent.length > 0 ? (
        <>
          <button
            type="button"
            className={linkClass + ' justify-self-start'}
            aria-expanded={expanded}
            onClick={(event) => {
              event.currentTarget.focus();
              setExpanded(!expanded);
            }}
          >
            {t('finance.rejectedMarks', { count: recent.length })}
          </button>
          {expanded ? <ul>{recent.map(row)}</ul> : null}
        </>
      ) : null}
    </section>
  );
}
