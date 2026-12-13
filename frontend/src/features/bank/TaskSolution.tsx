import { type ReactElement, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { quietButtonClass } from '../../components/ui/Form.tsx';
import { ChevronDownIcon } from '../../components/ui/icons.tsx';
import { Markdown } from '../../lib/markdown/Markdown.tsx';
import { questionNumbers } from '../assignment/StudentBlocks.tsx';
import type { StudentBlock } from '../assignment/studentView.ts';
import { type BankRefusal, type SolutionBlock, asBankRefusal } from './api.ts';
import { bankRefusalText, isGone } from './refusals.ts';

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
      aria-label={t('bank.solutionLabel', { task })}
      aria-describedby={solution.problem === null ? undefined : solution.problemId}
      onClick={() => {
        if (!solution.busy) {
          solution.toggle();
        }
      }}
      className={`${quietButtonClass} gap-2`}
    >
      {t('bank.solution')}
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

function SolutionAnswer({
  block,
  solution,
}: {
  readonly block: StudentBlock | undefined;
  readonly solution: SolutionBlock;
}): ReactElement | null {
  const { t } = useTranslation();
  const options = optionTexts(block, solution);
  if (options.length > 0) {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-small text-text-muted">{t('bank.correctOptions')}</p>
        <ul className="flex flex-col gap-1">
          {options.map((text, index) => (
            <li key={index} dir="auto" className="break-words">
              {text}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (solution.structure !== undefined)
    return <p className="break-words">{solution.structure.keys.map((v, i) => String(i + 1) + '. ' + v).join(' · ')}</p>;
  if (solution.accepted_answers !== undefined && solution.accepted_answers.length > 0) {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-small text-text-muted">{t('bank.acceptedAnswers')}</p>
        <p dir="auto" className="break-words">
          {solution.accepted_answers.join(', ')}
        </p>
      </div>
    );
  }
  if (solution.value !== undefined) {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-small text-text-muted">{t('bank.correctOptions')}</p>
        <p className="tabular">
          {solution.tolerance === undefined
            ? solution.value
            : t('bank.numberAnswer', { value: solution.value, tolerance: solution.tolerance })}
        </p>
      </div>
    );
  }
  return null;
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
        className="flex flex-col gap-4 border-s-2 border-border ps-4"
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
                  <SolutionAnswer block={block} solution={entry} />
                  {entry.explanation === undefined ? null : (
                    <div className="flex flex-col gap-1">
                      <p className="text-small text-text-muted">{t('bank.explanation')}</p>
                      <Markdown source={entry.explanation} />
                    </div>
                  )}
                </div>
              );
            })
          : null}
      </div>
    </>
  );
}
