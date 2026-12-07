import type { TFunction } from 'i18next';

import { refusalText } from '../../components/ui/Refusal.tsx';
import type { BankRefusal } from './api.ts';

const busyRetrySeconds = 5;

export function isGone(refusal: BankRefusal): boolean {
  return refusal.error.status === 404;
}

export function bankRefusalText(t: TFunction, refusal: BankRefusal): string {
  if (refusal.error.status === 503) {
    return t('bank.busy', { count: refusal.retryAfter ?? busyRetrySeconds });
  }
  return refusalText(t, refusal.error, refusal.retryAfter, undefined);
}
