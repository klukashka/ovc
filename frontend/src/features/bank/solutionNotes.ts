import type { SolutionBlock } from './api.ts';

export interface SolutionNotes {
  readonly key?: 'ФИПИ' | 'OVC';
  readonly explanation: string;
  readonly byOVC?: boolean;
  readonly scoring?: string;
  readonly criteriaPage?: string;
  readonly keyPage?: string;
}

export function solutionNotes(entry: SolutionBlock): SolutionNotes {
  const original = entry.explanation ?? '';
  if (/[`*_[\]<>|\\]/u.test(original)) return { explanation: original };

  let explanation = original;
  const header = /^Ключ (ФИПИ|OVC)(?:, с\. (\d{1,3})(?:: | · |\. )|: | · )/u.exec(original);
  const issuer = header?.[1];
  let key: SolutionNotes['key'];
  let page: string | undefined;
  if (header && (issuer === 'ФИПИ' || issuer === 'OVC')) {
    const answers = entry.accepted_answers;
    const expected = entry.value === undefined ? answers?.join(' или ') : entry.value.replace('.', ',');
    if (!expected || expected.includes('\n') || (issuer === 'OVC' && header[2])) return { explanation: original };
    const prefix = header[0] + expected;
    if (!original.startsWith(prefix)) return { explanation: original };
    const rest = original.slice(prefix.length);
    if (rest && !/^(?:\.(?: |\n|$)|\n)/u.test(rest)) return { explanation: original };
    key = issuer;
    page = header[2];
    explanation = rest.replace(/^\./u, '').trimStart();
  }

  const byOVC = explanation.startsWith('Пояснение OVC. ');
  if (byOVC) explanation = explanation.slice('Пояснение OVC. '.length);
  const source = /Критерии ФИПИ, с\. (\d{1,3}(?:–\d{1,3})?)\.(?: Ключ ФИПИ, с\. (\d{1,3})\.)?$/u.exec(explanation);
  if (source && source.index > 0) {
    const before = explanation.slice(0, source.index);
    if (!before.endsWith('. ') && !before.endsWith('.\n') && !before.endsWith('\n\n')) return { explanation: original };
  }
  if (source?.[2] && (key === 'OVC' || (page && page !== source[2]))) return { explanation: original };
  if (source) explanation = explanation.slice(0, source.index).trimEnd();
  const scoring =
    /(?:^|\. )((?:1 балл за (?:полностью )?верный ответ, иначе 0|Верный ответ — 1 балл, иначе 0|За точный набор — 1 балл, иначе 0|Точный набор — 2 балла, одна ошибка — 1, иначе 0)\.)$/u;
  const last = explanation.split('\n').at(-1) ?? '';
  const score = scoring.exec(last)?.[1];
  if (score) explanation = explanation.slice(0, -score.length).trimEnd();
  const keyPage = page ?? source?.[2];
  if (byOVC && !explanation.trim()) return { explanation: original };
  return {
    explanation,
    byOVC,
    ...(key ? { key } : {}),
    ...(score ? { scoring: score } : {}),
    ...(source?.[1] ? { criteriaPage: source[1] } : {}),
    ...(keyPage ? { keyPage } : {}),
  };
}
