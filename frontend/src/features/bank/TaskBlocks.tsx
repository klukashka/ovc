import { type ReactElement, type ReactNode, useId } from 'react';
import { useTranslation } from 'react-i18next';

import { TaskResources } from '../../lib/files/TaskResources.tsx';
import { Markdown } from '../../lib/markdown/Markdown.tsx';
import { StructuredAnswer } from '../assignment/StructuredAnswer.tsx';
import { MaterialEntry, Pictures, questionNumbers } from '../assignment/StudentBlocks.tsx';
import type { StudentBlock } from '../assignment/studentView.ts';
import { type PictureRecovery, pictureKey } from './search.ts';
import type { TaskView } from './taskView.ts';

export type QuestionBlock = Exclude<StudentBlock, { readonly type: 'instruction' | 'material' }>;

export function taskMetadata(view: TaskView, line: string | null): string {
  return [line, view.topic.name, view.bank === 'shared' ? view.sourceName : view.title]
    .filter((entry) => entry !== null && entry !== '')
    .join(' · ');
}

export function firstPrompt(view: TaskView): string {
  for (const block of view.blocks) {
    if (block.type === 'instruction') {
      return block.text;
    }
    if (block.type !== 'material') {
      return block.prompt;
    }
  }
  return '';
}

function TaskBlock({
  view,
  block,
  question,
  origin,
  pictures,
  extra,
  options,
}: {
  readonly view: TaskView;
  readonly block: StudentBlock;
  readonly question: number;
  readonly origin: string;
  readonly pictures: PictureRecovery;
  readonly extra: (block: QuestionBlock, question: number) => ReactNode;
  readonly options: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const labelId = useId();
  if (block.type === 'instruction') {
    return (
      <>
        <Markdown promptTables source={block.text} />
        {block.resources ? <TaskResources resources={block.resources} /> : null}
      </>
    );
  }
  if (block.type === 'material') {
    return block.material === null ? null : <MaterialEntry material={block.material} origin={origin} />;
  }
  return (
    <div role="group" aria-labelledby={labelId} className="flex min-w-0 flex-col gap-3">
      <p id={labelId} className="text-label text-text-muted">
        {t('bank.question', { number: question })}
      </p>
      <Markdown promptTables source={block.prompt} />
      <Pictures
        key={pictures.revision}
        images={block.images}
        origin={origin}
        onAddressFailed={(address, index) => {
          pictures.onFailed(pictureKey(view.id, block.id, index), address);
        }}
        onAddressLoaded={(address, index) => {
          pictures.onLoaded(pictureKey(view.id, block.id, index), address);
        }}
      />
      {block.resources ? <TaskResources resources={block.resources} /> : null}
      {extra(block, question)}
      {(options || view.bank === 'own') && 'structure' in block ? (
        <StructuredAnswer kind={block.type} view={block.structure} value={[]} disabled onChange={() => undefined} />
      ) : null}
      {(options || view.bank === 'own') && (block.type === 'single_choice' || block.type === 'multiple_choice') ? (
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

function nothingExtra(): ReactNode {
  return null;
}

export function TaskBlocks({
  view,
  pictures,
  extra = nothingExtra,
  options = false,
}: {
  readonly view: TaskView;
  readonly pictures: PictureRecovery;
  readonly extra?: (block: QuestionBlock, question: number) => ReactNode;
  readonly options?: boolean;
}): ReactElement {
  const numbers = questionNumbers(view.blocks);
  const origin = window.location.origin;
  return (
    <ol className="flex flex-col gap-4">
      {view.blocks.map((block) => (
        <li key={block.id} className="min-w-0">
          <TaskBlock
            view={view}
            block={block}
            question={numbers.get(block.id) ?? 0}
            origin={origin}
            pictures={pictures}
            extra={extra}
            options={options}
          />
        </li>
      ))}
    </ol>
  );
}
