export function parseMoney(value: string, allowZero = false): number | null {
  const parts = /^(\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,](\d{1,2}))?$/u.exec(value.trim());
  if (parts?.[1] === undefined) return null;
  const total = Number(parts[1].replace(/\s/gu, '')) * 100 + Number((parts[2] ?? '').padEnd(2, '0'));
  return total > 100000000 || (!allowZero && total === 0) ? null : total;
}
export function formatMoney(kopecks: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'RUB',
    minimumFractionDigits: kopecks % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(kopecks / 100);
}
export function moneyInput(kopecks: number | null): string {
  return kopecks === null ? '' : (kopecks / 100).toFixed(kopecks % 100 === 0 ? 0 : 2).replace('.', ',');
}

export function signedMoney(kopecks: number, locale: string): string {
  const sign = kopecks < 0 ? '−' : kopecks > 0 ? '+' : '';
  return sign + formatMoney(Math.abs(kopecks), locale);
}
