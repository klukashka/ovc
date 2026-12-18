import type { TFunction } from 'i18next';
import { type ReactElement } from 'react';
import { Link } from 'react-router';
import { linkClass } from '../../../components/ui/Form.tsx';
import type { Ledger } from './api.ts';

export function ledgerLabel(t: TFunction, l: Ledger, access: boolean): string {
  return l.kind === 'shared'
    ? access
      ? t('finance.shared')
      : t('finance.suspended')
    : t('finance.private') + ' — ' + t(`finance.${l.origin}`);
}
export function Recipient({
  name,
  email,
}: {
  readonly name: string | null;
  readonly email: string | null;
}): ReactElement {
  return (
    <p className="wrap-anywhere">
      <bdi dir="auto">{name}</bdi>
      <br />
      <bdi dir="auto">{email}</bdi>
    </p>
  );
}
export function Details({
  title,
  id,
  note,
  label,
}: {
  readonly title: string | null;
  readonly id: string | null;
  readonly note: string | null;
  readonly label: string | null;
}): ReactElement {
  return (
    <>
      {title !== null && id !== null ? (
        <Link dir="auto" className={linkClass} to={'/lessons/' + encodeURIComponent(id)}>
          {title}
        </Link>
      ) : null}
      {label === null ? null : <p className="text-small text-text-muted">{label}</p>}
      {note === null ? null : (
        <p dir="auto" className="whitespace-pre-wrap">
          {note}
        </p>
      )}
    </>
  );
}
