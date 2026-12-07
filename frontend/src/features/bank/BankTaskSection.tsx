import { type ReactElement, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { quietButtonClass } from '../../components/ui/Form.tsx';
import { useFocusOnMount } from '../../components/ui/LiveNotice.tsx';
import { useApiClient } from '../../lib/api/client.ts';
import { Markdown } from '../../lib/markdown/Markdown.tsx';
import { MaterialEntry, Pictures, questionNumbers } from '../assignment/StudentBlocks.tsx';
import type { StudentBlock } from '../assignment/studentView.ts';
import { type SolutionBlock, fetchSolution, ownTaskAddress } from './api.ts';
import { CollectActions } from './CollectActions.tsx';
import { TaskCheck, isCheckedBlock } from './TaskCheck.tsx';
import { SolutionButton, SolutionPanel, useTaskSolution } from './TaskSolution.tsx';
import type { TaskView } from './taskView.ts';

export function GoneTask(): ReactElement {
  const { t } = useTranslation();
  const element = useRef<HTMLParagraphElement>(null);
  useFocusOnMount(element);
  return (
    <p ref={element} role="status" tabIndex={-1} data-task-anchor="" className="py-6 text-text-muted outline-none">
      {t('bank.gone')}
    </p>
  );
}

function metadata(view: TaskView, line: string | null): string {
  return [line, view.topic.name, view.bank === 'shared' ? view.sourceName : view.title]
    .filter((entry) => entry !== null && entry !== '')
    .join(' · ');
}

function TaskBlock({
  view,
  block,
  question,
  number,
  origin,
  onGone,
  onAddressFailed,
}: {
  readonly view: TaskView;
  readonly block: StudentBlock;
  readonly question: number;
  readonly number: number;
  readonly origin: string;
  readonly onGone: () => void;
  readonly onAddressFailed: (address: string) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const labelId = useId();
  if (block.type === 'instruction') {
    return <Markdown source={block.text} />;
  }
  if (block.type === 'material') {
    return block.material === null ? null : <MaterialEntry material={block.material} origin={origin} />;
  }
  return (
    <div role="group" aria-labelledby={labelId} className="flex min-w-0 flex-col gap-3">
      <p id={labelId} className="text-label text-text-muted">
        {t('bank.question', { number: question })}
      </p>
      <Markdown source={block.prompt} />
      <Pictures images={block.images} origin={origin} onAddressFailed={onAddressFailed} />
      {view.bank === 'shared' && isCheckedBlock(block) ? (
        <TaskCheck taskId={view.id} block={block} question={question} task={number} onGone={onGone} />
      ) : null}
      {view.bank === 'own' && (block.type === 'single_choice' || block.type === 'multiple_choice') ? (
        <ol className="flex list-decimal flex-col gap-1 ps-5">
          {block.options.map((option) => (
            <li key={option.id} dir="auto" className="break-words">
              {option.text}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

export function BankTaskSection({
  view,
  number,
  onGone,
  onAddressFailed,
}: {
  readonly view: TaskView;
  readonly number: number;
  readonly onGone: () => void;
  readonly onAddressFailed: (address: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const headingId = useId();
  const own = view.solution;
  const solution = useTaskSolution(
    own === null
      ? (): Promise<readonly SolutionBlock[]> => fetchSolution(client, view.id)
      : (): Promise<readonly SolutionBlock[]> => Promise.resolve(own),
    onGone,
  );
  const numbers = questionNumbers(view.blocks);
  const line = view.line === null ? null : t('bank.lineNumber', { number: view.line });
  const origin = window.location.origin;
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-4 border-t border-border py-6">
      <div className="flex flex-col gap-1">
        <h2 id={headingId} tabIndex={-1} data-task-anchor="" className="font-serif text-heading outline-none">
          {t('bank.task', { number })}
        </h2>
        <p dir="auto" className="text-small break-words text-text-muted">
          {metadata(view, line)}
        </p>
      </div>
      <ol className="flex flex-col gap-4">
        {view.blocks.map((block) => (
          <li key={block.id} className="min-w-0">
            <TaskBlock
              view={view}
              block={block}
              question={numbers.get(block.id) ?? 0}
              number={number}
              origin={origin}
              onGone={onGone}
              onAddressFailed={onAddressFailed}
            />
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-start gap-2">
        <SolutionButton solution={solution} task={number} />
        <span className="grow" />
        <CollectActions
          view={view}
          number={number}
          onGone={onGone}
          leading={
            view.bank === 'own' ? (
              <Link
                to={ownTaskAddress(view.id)}
                aria-label={t('bank.editLabel', { task: number })}
                className={quietButtonClass}
              >
                {t('bank.edit')}
              </Link>
            ) : null
          }
        />
      </div>
      <SolutionPanel solution={solution} blocks={view.blocks} task={number} />
    </section>
  );
}
