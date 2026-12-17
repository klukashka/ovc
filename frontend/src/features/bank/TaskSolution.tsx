import { type ReactElement, type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ChevronDownIcon, Outline } from '../../components/ui/icons.tsx';
import { Markdown } from '../../lib/markdown/Markdown.tsx';
import { questionNumbers } from '../assignment/StudentBlocks.tsx';
import type { StudentBlock } from '../assignment/studentView.ts';
import { type BankRefusal, type SolutionBlock, asBankRefusal } from './api.ts';
import { bankRefusalText, isGone } from './refusals.ts';
import { solutionNotes } from './solutionNotes.ts';

export interface TaskSolution {
  readonly open: boolean;
  readonly busy: boolean;
  readonly content: readonly SolutionBlock[] | null;
  readonly problem: string | null;
  readonly panelId: string;
  readonly problemId: string;
  readonly toggle: () => void;
}

export function useTaskSolution(load: () => Promise<readonly SolutionBlock[]>, onGone: () => void): TaskSolution {
  const { t } = useTranslation();
  const panelId = useId();
  const problemId = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [content, setContent] = useState<readonly SolutionBlock[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function fetchContent(): Promise<void> {
    setBusy(true);
    setProblem(null);
    try {
      setContent(await load());
      setOpen(true);
    } catch (thrown: unknown) {
      const refusal: BankRefusal = asBankRefusal(thrown);
      if (isGone(refusal)) {
        onGone();
        return;
      }
      setProblem(bankRefusalText(t, refusal));
    } finally {
      setBusy(false);
    }
  }

  return {
    open,
    busy,
    content,
    problem,
    panelId,
    problemId,
    toggle: (): void => {
      if (open) {
        setOpen(false);
        return;
      }
      if (content === null) {
        void fetchContent();
        return;
      }
      setOpen(true);
    },
  };
}

export function SolutionButton({
  solution,
  task,
}: {
  readonly solution: TaskSolution;
  readonly task: number;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      aria-expanded={solution.open}
      aria-controls={solution.panelId}
      aria-busy={solution.busy}
      aria-disabled={solution.busy}
      aria-label={t(solution.open ? 'bank.hideSolutionLabel' : 'bank.solutionLabel', { task })}
      aria-describedby={solution.problem === null ? undefined : solution.problemId}
      onClick={(event) => {
        if (!solution.busy) {
          event.currentTarget.focus({ preventScroll: true });
          solution.toggle();
        }
      }}
      className="bank-tab inline-flex min-h-11 items-center justify-center gap-2 text-button text-accent-text aria-disabled:opacity-60"
    >
      {solution.open ? <span aria-hidden="true" className="bank-join" /> : null}
      <Outline size={20}>
        <path d="M8 4Q5 2 1.5 3.5v9Q5 11 8 13q3-2 6.5-.5v-9Q11 2 8 4v9" />
      </Outline>
      {solution.open ? t('bank.hideSolution') : t('bank.solution')}
      <span aria-hidden="true" className={`text-icon ${solution.open ? 'rotate-180' : ''}`}>
        <ChevronDownIcon />
      </span>
    </button>
  );
}

function optionTexts(block: StudentBlock | undefined, solution: SolutionBlock): readonly string[] {
  if (block === undefined || (block.type !== 'single_choice' && block.type !== 'multiple_choice')) {
    return [];
  }
  const correct = new Set((solution.options ?? []).filter((option) => option.correct).map((option) => option.id));
  return block.options.filter((option) => correct.has(option.id)).map((option) => option.text);
}

function SolutionRow({ label, children }: { readonly label: string; readonly children: ReactNode }): ReactElement {
  return (
    <div className="grid min-w-0 grid-cols-[min(32%,6.75rem)_minmax(0,1fr)] items-baseline gap-x-3 border-t border-border py-2.5 @min-[32rem]:gap-x-4">
      <dt className="text-small font-semibold text-text-muted [overflow-wrap:anywhere]">{label}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function SolutionDetails({
  block,
  entry,
}: {
  readonly block: StudentBlock | undefined;
  readonly entry: SolutionBlock;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const notes = solutionNotes(entry);
  const reference = [
    notes.keyPage
      ? t('bank.keyPage', { page: notes.keyPage })
      : notes.key === 'ФИПИ'
        ? t('bank.fipiKey')
        : notes.key === 'OVC'
          ? t('bank.ovcKey')
          : undefined,
    notes.byOVC && t('bank.ovcExplanation'),
    notes.criteriaPage && t('bank.criteriaPage', { page: notes.criteriaPage }),
  ]
    .filter(Boolean)
    .join(' ');
  const decimal = (value: string): string => (i18n.language.startsWith('ru') ? value.replace('.', ',') : value);
  const options = optionTexts(block, entry);
  const answers = entry.accepted_answers ?? [];
  return (
    <dl className="min-w-0 text-body-phone font-normal">
      {options.length > 0 ? (
        <SolutionRow label={t('bank.answer')}>
          <ul className="flex flex-col gap-1">
            {options.map((text, index) => (
              <li key={index} dir="auto">
                {text}
              </li>
            ))}
          </ul>
        </SolutionRow>
      ) : entry.structure !== undefined ? (
        <SolutionRow label={t('bank.answer')}>
          {entry.structure.keys.map((v, i) => String(i + 1) + '. ' + v).join(' · ')}
        </SolutionRow>
      ) : answers.length > 0 ? (
        <SolutionRow label={t('bank.answer')}>
          <p dir="auto">{answers.join(', ')}</p>
        </SolutionRow>
      ) : entry.value !== undefined ? (
        <SolutionRow label={t('bank.answer')}>
          <p className="tabular">
            {entry.tolerance === undefined || /^0+(?:[.,]0+)?$/u.test(entry.tolerance)
              ? decimal(entry.value)
              : t('bank.numberAnswer', { value: decimal(entry.value), tolerance: decimal(entry.tolerance) })}
          </p>
        </SolutionRow>
      ) : null}
      {notes.explanation ? (
        <SolutionRow label={t('bank.explanation')}>
          <Markdown source={notes.explanation} />
        </SolutionRow>
      ) : null}
      {notes.scoring ? <SolutionRow label={t('bank.solutionScoring')}>{notes.scoring}</SolutionRow> : null}
      {reference ? (
        <SolutionRow label={t('bank.solutionSource')}>
          <p className="text-text-muted">{reference}</p>
        </SolutionRow>
      ) : null}
    </dl>
  );
}

export function SolutionPanel({
  solution,
  blocks,
  task,
}: {
  readonly solution: TaskSolution;
  readonly blocks: readonly StudentBlock[];
  readonly task: number;
}): ReactElement {
  const { t } = useTranslation();
  const numbers = questionNumbers(blocks);
  const content = solution.content ?? [];
  const shown = content.filter(
    (entry) =>
      entry.explanation !== undefined ||
      entry.value !== undefined ||
      entry.structure !== undefined ||
      (entry.accepted_answers?.length ?? 0) > 0 ||
      (entry.options ?? []).some((option) => option.correct),
  );
  return (
    <>
      {solution.problem === null ? null : (
        <p id={solution.problemId} role="alert" className="text-small text-danger">
          {solution.problem}
        </p>
      )}
      <div
        id={solution.panelId}
        role="region"
        aria-label={t('bank.solutionFor', { task })}
        hidden={!solution.open}
        className="bank-panel @container flex min-w-0 flex-col gap-4"
      >
        {solution.open && shown.length === 0 ? <p className="text-text-muted">{t('bank.noSolution')}</p> : null}
        {solution.open
          ? shown.map((entry) => {
              const block = blocks.find((candidate) => candidate.id === entry.block_id);
              return (
                <div key={entry.block_id} className="flex flex-col gap-2">
                  <p className="text-label text-text-muted">
                    {t('bank.question', { number: numbers.get(entry.block_id) ?? 0 })}
                  </p>
                  <SolutionDetails block={block} entry={entry} />
                </div>
              );
            })
          : null}
      </div>
    </>
  );
}
