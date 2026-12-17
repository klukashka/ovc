import {
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import { ModalDialog } from '../../components/ui/Dialog.tsx';
import { UndoIcon } from '../../components/ui/icons.tsx';
import { actionClass, quietButtonClass, fieldClass, linkClass } from '../../components/ui/Form.tsx';
import { studentFileAddress } from '../../lib/files/downloadAddress.ts';
import { TaskResources } from '../../lib/files/TaskResources.tsx';
import { Markdown } from '../../lib/markdown/Markdown.tsx';
import { cutToCodePoints } from '../../lib/cutToCodePoints.ts';
import { formatStorage } from '../settings/storageAmount.ts';
import { type Answer, type QuestionBlock, emptyAnswer, isQuestion, sameAnswer } from './api.ts';
import { StructuredAnswer } from './StructuredAnswer.tsx';
import { acceptList } from './fileKinds.ts';
import type { StudentAssignment, StudentBlock, StudentFile, StudentMaterial } from './studentView.ts';

const writtenAnswerLimit = 20_000;
const shortAnswerLimit = 500;

const shortNumberLimit = 64;

const noOptions: ReadonlySet<string> = new Set();

const pictureMaxHeight = 'var(--spacing) * 80';

function pictureBox(image: StudentFile): CSSProperties | undefined {
  if (image.width === null || image.height === null) {
    return undefined;
  }
  return {
    width: `min(${String(image.width)}px, 100%, calc(${pictureMaxHeight} * ${String(image.width)} / ${String(image.height)}))`,
  };
}

export interface Answering {
  readonly uploading?: ReadonlySet<string>;
  readonly answers: ReadonlyMap<string, Answer>;
  readonly editable: ReadonlySet<string>;
  readonly onChange: (block: QuestionBlock, answer: Answer) => void;
  readonly fileControl: (block: Extract<QuestionBlock, { readonly type: 'file' }>, answer: Answer) => ReactNode;
  readonly below: (block: QuestionBlock) => ReactNode;
  readonly invalid: ReadonlySet<string>;
  readonly correctOptions: (block: QuestionBlock) => ReadonlySet<string>;
}

export function Pictures({
  images,
  origin,
  onAddressFailed,
  onAddressLoaded,
}: {
  readonly images: readonly StudentFile[];
  readonly origin: string;
  readonly onAddressFailed: ((address: string, index: number) => void) | null;
  readonly onAddressLoaded?: (address: string, index: number) => void;
}): ReactElement | null {
  if (images.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-wrap gap-3">
      {images.map((image, index) => {
        const address = studentFileAddress(image.url, origin);
        return address === null ? (
          <span key={index} dir="auto" className="text-small break-words text-text-muted">
            {image.filename}
          </span>
        ) : (
          <img
            key={index}
            src={address}
            alt={image.filename}
            width={image.width ?? undefined}
            height={image.height ?? undefined}
            style={pictureBox(image)}
            referrerPolicy="no-referrer"
            onError={(event) => {
              if (event.currentTarget.isConnected) {
                onAddressFailed?.(address, index);
              }
            }}
            onLoad={(event) => {
              if (event.currentTarget.isConnected) {
                onAddressLoaded?.(address, index);
              }
            }}
            className="h-auto max-h-80 w-auto max-w-full rounded-md border border-border"
          />
        );
      })}
    </div>
  );
}

export function MaterialEntry({
  material,
  origin,
}: {
  readonly material: StudentMaterial;
  readonly origin: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const address = studentFileAddress(material.url, origin);
  const details = `${material.filename} · ${formatStorage(material.sizeBytes, i18n.language)}`;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-small text-text-muted">{t('assignment.material')}</p>
      {address === null ? (
        <p dir="auto" className="text-strong break-words">
          {material.title}
        </p>
      ) : (
        <a
          href={address}
          download={material.filename}
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
          dir="auto"
          className={`${linkClass} break-words`}
        >
          {material.title}
        </a>
      )}
      <p dir="auto" className="text-small break-words text-text-muted">
        {details}
      </p>
    </div>
  );
}

function ChoiceField({
  block,
  answer,
  editable,
  correct,
  onChange,
}: {
  readonly block: Extract<QuestionBlock, { readonly type: 'single_choice' | 'multiple_choice' }>;
  readonly answer: Answer | null;
  readonly editable: boolean;
  readonly correct: ReadonlySet<string>;
  readonly onChange: (answer: Answer) => void;
}): ReactElement {
  const { t } = useTranslation();
  const single = block.type === 'single_choice';
  return (
    <div className="flex flex-col gap-2">
      {block.options.map((option) => (
        <label key={option.id} className="flex min-h-11 items-center gap-3">
          <input
            type={single ? 'radio' : 'checkbox'}
            name={block.id}
            value={option.id}
            {...(answer === null
              ? {}
              : {
                  checked: answer.optionIds.includes(option.id),
                  disabled: !editable,
                  onChange: (event: { readonly currentTarget: HTMLInputElement }): void => {
                    const checked = event.currentTarget.checked;
                    const optionIds = single
                      ? [option.id]
                      : checked
                        ? [...answer.optionIds.filter((id) => id !== option.id), option.id]
                        : answer.optionIds.filter((id) => id !== option.id);
                    onChange({ ...answer, optionIds });
                  },
                })}
          />
          <span dir="auto" className="break-words">
            {option.text}
          </span>
          {correct.has(option.id) ? (
            <span data-correct-option="" className="text-small font-medium text-success">
              {t('assignment.revealed.correct')}
            </span>
          ) : null}
        </label>
      ))}
    </div>
  );
}

type AnswerMode = 'text' | 'file';

function needsReplacement(answer: Answer, next: AnswerMode | null): boolean {
  if (next === null) return answer.files.length > 0 || answer.text !== '';
  return next === 'text' ? answer.files.length > 0 : answer.text !== '';
}

function ReplacementDialog({
  mode,
  trigger,
  onCancel,
  onConfirm,
}: {
  readonly mode: AnswerMode;
  readonly trigger: RefObject<HTMLElement | null>;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const title = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <ModalDialog open busy={false} labelledBy={title} returnFocus={trigger} initialFocus={cancel} onClose={onCancel}>
      <h2 id={title} className="text-heading">
        {t('assignment.mode.replace')}
      </h2>
      <p>{t(mode === 'file' ? 'assignment.mode.loseFiles' : 'assignment.mode.loseText')}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" ref={cancel} className={quietButtonClass} onClick={onCancel}>
          {t('assignment.submit.cancel')}
        </button>
        <button type="button" className={actionClass} onClick={onConfirm}>
          {t('assignment.mode.confirm')}
        </button>
      </div>
    </ModalDialog>
  );
}

export function availableRestore(): HTMLButtonElement | null {
  return document.querySelector<HTMLButtonElement>('[data-use-answer]:not([aria-disabled="true"]):enabled');
}

export function RestoreAnswer({
  block,
  current,
  mine,
  editable,
  uploading,
  loading,
  conflict,
  onApply,
}: {
  readonly block: QuestionBlock;
  readonly current: Answer;
  readonly mine: Answer;
  readonly editable: boolean;
  readonly uploading: boolean;
  readonly loading: boolean;
  readonly conflict: boolean;
  readonly onApply: (answer: Answer) => void;
}): ReactElement {
  const { t } = useTranslation();
  const trigger = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState<{ current: Answer; mine: Answer } | null>(null);
  const blocked = !editable || uploading || loading || conflict;
  const unchanged = pending !== null && sameAnswer(block, current, pending.current);
  const valid = !blocked && unchanged && sameAnswer(block, mine, pending.mine);
  if (pending !== null && !valid) setPending(null);
  useEffect(() => {
    if (blocked && document.activeElement === trigger.current) {
      (availableRestore() ?? document.querySelector<HTMLElement>('main h1'))?.focus();
    }
  }, [blocked]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        data-use-answer=""
        aria-disabled={blocked}
        tabIndex={blocked ? -1 : 0}
        onClick={() => {
          if (blocked) return;
          const next = mine.text !== '' ? 'text' : mine.files.length > 0 ? 'file' : null;
          if (block.type === 'file' && block.allowTextAnswer && needsReplacement(current, next)) {
            setPending({ current, mine });
            return;
          }
          onApply(mine);
        }}
        aria-label={t('assignment.conflict.use')}
        className={actionClass}
      >
        <UndoIcon />
        {t('assignment.conflict.useShort')}
      </button>
      {valid ? (
        <ReplacementDialog
          mode={current.text ? 'text' : 'file'}
          trigger={trigger}
          onCancel={() => {
            setPending(null);
          }}
          onConfirm={() => {
            setPending(null);
            onApply(mine);
          }}
        />
      ) : null}
    </>
  );
}

function OptionalWrittenAnswer({
  block,
  children,
  answer,
  editable,
  uploading,
  invalid,
  onChange,
}: {
  readonly block: Extract<QuestionBlock, { readonly type: 'file' }>;
  readonly children: ReactNode;
  readonly answer: Answer | null;
  readonly editable: boolean;
  readonly uploading: boolean;
  readonly invalid: boolean;
  readonly onChange: (answer: Answer) => void;
}): ReactElement {
  const { t } = useTranslation();
  const name = useId();
  const [emptyMode, setEmptyMode] = useState<AnswerMode>('file');
  const [pending, setPending] = useState<{ next: AnswerMode; answer: Answer | null } | null>(null);
  const [previewText, setPreviewText] = useState('');
  const fileInput = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLInputElement>(null);
  const text = answer?.text ?? previewText;
  const hasFiles = (answer?.files.length ?? 0) > 0;
  const mode = text !== '' ? 'text' : hasFiles ? 'file' : emptyMode;
  const previous = pending?.answer ?? emptyAnswer;
  const valid = pending !== null && editable && !uploading && sameAnswer(block, previous, answer ?? emptyAnswer);
  if (pending !== null && !valid) setPending(null);

  function cancelReplacement(): void {
    setPending(null);
  }

  function switchTo(next: AnswerMode): void {
    setEmptyMode(next);
    setPreviewText('');
    if (answer !== null && (text !== '' || hasFiles)) {
      onChange(emptyAnswer);
    }
    setPending(null);
  }

  return (
    <div className="flex flex-col gap-2">
      {editable ? (
        <fieldset className="flex flex-wrap gap-x-4">
          <legend>{t('assignment.mode.label')}</legend>
          {(['file', 'text'] as const).map((value) => (
            <label key={value} className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name={name}
                checked={mode === value}
                disabled={uploading}
                onChange={(event) => {
                  trigger.current = event.currentTarget;
                  const previewFiles = fileInput.current?.querySelector('input')?.files?.length ?? 0;
                  if (answer === null ? text !== '' || previewFiles > 0 : needsReplacement(answer, value)) {
                    setPending({ next: value, answer });
                  } else {
                    switchTo(value);
                  }
                }}
              />
              {t(value === 'text' ? 'assignment.mode.text' : 'assignment.mode.file')}
            </label>
          ))}
        </fieldset>
      ) : null}
      {mode === 'text' ? (
        <label className="flex flex-col gap-1">
          {t('assignment.answer')}
          <textarea
            rows={5}
            dir="auto"
            className={`${fieldClass} py-2`}
            value={text}
            readOnly={!editable}
            aria-invalid={invalid || undefined}
            onChange={(event) => {
              const value = cutToCodePoints(event.currentTarget.value, writtenAnswerLimit);
              setEmptyMode('text');
              if (answer === null) {
                setPreviewText(value);
              } else {
                onChange({ ...emptyAnswer, text: value });
              }
            }}
          />
          <span className="text-small text-text-muted">
            {t('assignment.lengthHint', { count: writtenAnswerLimit })}
          </span>
        </label>
      ) : (
        <div ref={fileInput}>{children}</div>
      )}
      {valid ? (
        <ReplacementDialog
          mode={mode}
          trigger={trigger}
          onCancel={cancelReplacement}
          onConfirm={() => {
            switchTo(pending.next);
          }}
        />
      ) : null}
    </div>
  );
}

function AnswerField({
  block,
  answering,
}: {
  readonly block: QuestionBlock;
  readonly answering: Answering | null;
}): ReactElement | null {
  const { t } = useTranslation();
  const fieldId = useId();
  const hintId = useId();
  const [preview, setPreview] = useState<readonly string[]>([]);
  const answer = answering === null ? null : (answering.answers.get(block.id) ?? emptyAnswer);
  const editable = answering?.editable.has(block.id) ?? true;
  const invalid = answering?.invalid.has(block.id) === true;
  const change = (next: Answer): void => {
    answering?.onChange(block, next);
  };
  const textProps =
    answer === null
      ? {}
      : {
          value: answer.text,
          readOnly: !editable,
          'aria-invalid': invalid ? true : undefined,
          onChange: (event: { readonly currentTarget: HTMLInputElement | HTMLTextAreaElement }): void => {
            change({ ...answer, text: event.currentTarget.value });
          },
        };
  switch (block.type) {
    case 'single_choice':
    case 'multiple_choice':
      return (
        <ChoiceField
          block={block}
          answer={answer}
          editable={editable}
          correct={answering?.correctOptions(block) ?? noOptions}
          onChange={change}
        />
      );
    case 'matching':
    case 'ordering':
    case 'cloze':
    case 'table':
      return (
        <StructuredAnswer
          kind={block.type}
          view={block.structure}
          value={answer === null ? preview : (answer.parts ?? [])}
          disabled={!editable}
          onChange={(parts) => {
            if (answer === null) setPreview(parts);
            else change({ ...answer, parts });
          }}
        />
      );
    case 'short_text':
    case 'short_number':
      return (
        <div className="flex flex-col gap-1">
          <label htmlFor={fieldId}>{t('assignment.answer')}</label>
          <input
            id={fieldId}
            type="text"
            inputMode={block.type === 'short_number' ? 'decimal' : 'text'}
            maxLength={block.type === 'short_number' ? shortNumberLimit : shortAnswerLimit}
            dir="auto"
            className={fieldClass}
            {...textProps}
          />
        </div>
      );
    case 'long_text':
      return (
        <div className="flex flex-col gap-1">
          <label htmlFor={fieldId}>{t('assignment.answer')}</label>
          <textarea
            id={fieldId}
            maxLength={block.maxLength}
            rows={5}
            dir="auto"
            aria-describedby={hintId}
            className={`${fieldClass} py-2`}
            {...textProps}
          />
          <p id={hintId} className="text-small text-text-muted">
            {t('assignment.lengthHint', { count: block.maxLength })}
          </p>
        </div>
      );
    case 'file': {
      const files =
        answering !== null && answer !== null ? (
          answering.fileControl(block, answer)
        ) : (
          <div className="flex flex-col gap-1">
            <label htmlFor={fieldId}>{t('assignment.attach')}</label>
            <input
              id={fieldId}
              type="file"
              multiple={block.maxFiles > 1}
              accept={acceptList(block.allowedKinds, block.allowedExtensions)}
              aria-describedby={hintId}
            />
            <p id={hintId} className="text-small text-text-muted">
              {t('assignment.fileHint', {
                kinds:
                  block.allowedExtensions?.join(', ') ??
                  block.allowedKinds.map((kind) => t(`assignment.kinds.${kind}`)).join(', '),
                count: block.maxFiles,
              })}
            </p>
          </div>
        );
      if (!block.allowTextAnswer) {
        return <>{files}</>;
      }
      return (
        <OptionalWrittenAnswer
          block={block}
          answer={answer}
          editable={editable}
          invalid={invalid}
          uploading={answering?.uploading?.has(block.id) ?? false}
          onChange={change}
        >
          {files}
        </OptionalWrittenAnswer>
      );
    }
  }
}

export function questionNumbers(blocks: readonly StudentBlock[]): ReadonlyMap<string, number> {
  const numbers = new Map<string, number>();
  for (const block of blocks) {
    if (isQuestion(block)) {
      numbers.set(block.id, numbers.size + 1);
    }
  }
  return numbers;
}

function checkerOf(type: QuestionBlock['type']): 'automatic' | 'tutor' {
  switch (type) {
    case 'single_choice':
    case 'multiple_choice':
    case 'short_text':
    case 'short_number':
    case 'matching':
    case 'ordering':
    case 'cloze':
    case 'table':
      return 'automatic';
    case 'long_text':
    case 'file':
      return 'tutor';
  }
}

function StudentBlockView({
  block,
  number,
  origin,
  answering,
  onAddressFailed,
}: {
  readonly block: StudentBlock;
  readonly number: number;
  readonly origin: string;
  readonly answering: Answering | null;
  readonly onAddressFailed: ((address: string) => void) | null;
}): ReactElement {
  const { t } = useTranslation();
  const promptId = useId();
  if (block.type === 'instruction') {
    return (
      <>
        <Markdown promptTables source={block.text} />
        {block.resources ? <TaskResources resources={block.resources} /> : null}
      </>
    );
  }
  if (block.type === 'material') {
    return block.material === null ? <></> : <MaterialEntry material={block.material} origin={origin} />;
  }
  return (
    <fieldset aria-describedby={promptId} data-question={block.id} className="flex min-w-0 flex-col gap-3">
      <legend className="mb-2 text-small text-text-muted">
        {answering === null || answering.editable.size === 0
          ? t('assignment.question', { number })
          : `${t('assignment.question', { number })} · ${t(`assignment.checker.${checkerOf(block.type)}`)}`}
      </legend>
      <div id={promptId}>
        <Markdown promptTables source={block.prompt} />
      </div>
      <Pictures images={block.images} origin={origin} onAddressFailed={onAddressFailed} />
      {block.resources ? <TaskResources resources={block.resources} /> : null}
      <AnswerField block={block} answering={answering} />
      {answering === null ? null : answering.below(block)}
    </fieldset>
  );
}

export function StudentBlocks({
  assignment,
  origin,
  answering = null,
  showTitle = true,
  onAddressFailed = null,
}: {
  readonly assignment: StudentAssignment;
  readonly origin: string;
  readonly answering?: Answering | null;
  readonly showTitle?: boolean;
  readonly onAddressFailed?: ((address: string) => void) | null;
}): ReactElement {
  const numbers = questionNumbers(assignment.blocks);
  return (
    <div className="flex flex-col gap-6">
      {showTitle ? (
        <h3 dir="auto" className="font-serif text-title break-words">
          {assignment.title}
        </h3>
      ) : null}
      <ol className="flex flex-col gap-6">
        {assignment.blocks.map((block) => (
          <li key={block.id} className="border-t border-border pt-4">
            <StudentBlockView
              block={block}
              number={numbers.get(block.id) ?? 0}
              origin={origin}
              answering={answering}
              onAddressFailed={onAddressFailed}
            />
          </li>
        ))}
      </ol>
    </div>
  );
}
