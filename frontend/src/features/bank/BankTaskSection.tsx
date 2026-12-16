import { type ReactElement, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { quietButtonClass } from '../../components/ui/Form.tsx';
import { useFocusOnMount } from '../../components/ui/LiveNotice.tsx';
import { useApiClient } from '../../lib/api/client.ts';
import { type SolutionBlock, fetchSolution, ownTaskAddress } from './api.ts';
import { CollectActions } from './CollectActions.tsx';
import type { BookmarkActions, PictureRecovery } from './search.ts';
import { TaskBlocks, taskMetadata } from './TaskBlocks.tsx';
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

export function BankTaskSection({
  view,
  bookmarks,
  number,
  onGone,
  pictures,
}: {
  readonly view: TaskView;
  readonly bookmarks: BookmarkActions;
  readonly number: number;
  readonly onGone: () => void;
  readonly pictures: PictureRecovery;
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
  const line = view.line === null ? null : t('bank.lineNumber', { number: view.line });
  const last = view.blocks.at(-1);
  const inline =
    view.bank === 'shared' &&
    last !== undefined &&
    isCheckedBlock(last) &&
    view.blocks.filter(isCheckedBlock).length === 1;
  const actions = (
    <div className={view.bank === 'shared' ? 'bank-footer' : 'bank-footer bank-personal'}>
      <div className="bank-actions">
        <SolutionButton solution={solution} task={number} />
        <CollectActions
          view={view}
          bookmarks={bookmarks}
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
    </div>
  );
  return (
    <section aria-labelledby={headingId} className="bank-card flex min-w-0 flex-col gap-4 border-t border-border py-6">
      <div className="flex flex-col gap-1">
        <h2 id={headingId} tabIndex={-1} data-task-anchor="" className="font-serif text-heading outline-none">
          {t('bank.task', { number })}
        </h2>
        <p dir="auto" className="text-small break-words text-text-muted">
          {taskMetadata(view, line)}
        </p>
      </div>
      <TaskBlocks
        view={view}
        pictures={pictures}
        extra={(block, question) =>
          view.bank === 'shared' && isCheckedBlock(block) ? (
            <TaskCheck
              taskId={view.id}
              block={block}
              question={question}
              task={number}
              onGone={onGone}
              actions={inline ? actions : null}
            />
          ) : null
        }
      />
      {inline ? null : actions}
    </section>
  );
}
