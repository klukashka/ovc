import {
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ActionMenu } from '../../components/ui/ActionMenu.tsx';
import { backButtonClass } from '../../components/ui/BackButton.tsx';
import { CloseButton } from '../../components/ui/CloseButton.tsx';
import {
  ChevronDownIcon,
  CrossIcon,
  DownloadIcon,
  ImageIcon,
  MoreIcon,
  TrashIcon,
} from '../../components/ui/icons.tsx';

import { IconButton } from '../../components/ui/Actions.tsx';
import { Tooltip } from '../../components/ui/Tooltip.tsx';
import { ComparisonProfile } from './ComparisonProfile.tsx';
import { ActionButton, fieldClass, quietButtonClass } from '../../components/ui/Form.tsx';
import { refusalText } from '../../components/ui/Refusal.tsx';
import { liftedItemClass } from '../../components/ui/reorderDrag.ts';
import { answerExtensions } from '../assignment/fileKinds.ts';
import { TaskResources } from '../../lib/files/TaskResources.tsx';
import { downloadAddress } from '../../lib/files/downloadAddress.ts';
import {
  withPoints,
  type Block,
  type ChoiceBlock,
  type ChoiceOption,
  type QuestionBlock,
  cutToCodePoints,
  fileKinds,
  isChoice,
  isQuestion,
  limits,
} from './blocks.ts';
import type { DisplayEntries, ImageInfo, MaterialInfo, PictureUpload, ProblemCode } from './display.ts';
import { Group, IntegerField, TextArea, TextInput, Warnings, focusId } from './fields.tsx';

import { StructuredEditor } from './StructuredEditor.tsx';
import './builder-block-layout.css';

export interface BlockActions {
  readonly change: (block: Block) => void;
  readonly move: (offset: -1 | 1, button: string) => void;
  readonly duplicate: () => void;
  readonly saveToBank?: () => void;
  readonly remove: () => void;
  readonly chooseMaterial: (opener: HTMLElement) => void;
  readonly addPicture: (file: File) => void;
  readonly removePicture: (attachmentId: string) => void;
  readonly dismissUpload: (key: string) => void;
  readonly focus: (id: string) => void;
  readonly startDrag: (event: ReactPointerEvent<HTMLElement>) => void;
}

export interface BlockContext {
  readonly prefix: string;
  readonly origin: string;
  readonly index: number;
  readonly count: number;
  readonly problems: readonly ProblemCode[];
  readonly materials: ReadonlyMap<string, MaterialInfo>;
  readonly resources: DisplayEntries['resources'];
  readonly images: ReadonlyMap<string, ImageInfo>;
  readonly uploads: readonly PictureUpload[];
  readonly canAddPictures: boolean;
  readonly full: boolean;
  readonly fullHint?: string;
  readonly addressFailed: (url: string) => void;
}

const optionProblems: readonly ProblemCode[] = [
  'too_few_options',
  'option_empty',
  'correct_count',
  'no_correct_option',
];
const answerProblems: readonly ProblemCode[] = ['no_accepted_answer', 'accepted_answer_empty'];

function useProblemText(problems: readonly ProblemCode[]): (codes: readonly ProblemCode[]) => string[] {
  const { t } = useTranslation();
  return (codes) => problems.filter((code) => codes.includes(code)).map((code) => t(`builder.problemCodes.${code}`));
}

function OptionsEditor({
  block,
  context,
  actions,
}: {
  readonly block: ChoiceBlock;
  readonly context: BlockContext;
  readonly actions: BlockActions;
}): ReactElement {
  const { t } = useTranslation();
  const warnings = useProblemText(context.problems)(optionProblems);
  const warningId = useId();
  const id = (part: string): string => focusId(context.prefix, block.id, part);

  function withOptions(options: readonly ChoiceOption[]): void {
    actions.change({ ...block, options });
  }

  function mark(index: number, checked: boolean): void {
    withOptions(
      block.options.map((option, position) =>
        block.type === 'single_choice'
          ? { ...option, correct: position === index }
          : position === index
            ? { ...option, correct: checked }
            : option,
      ),
    );
  }

  function removeOption(index: number): void {
    const next = block.options[index + 1] ?? block.options[index - 1];
    withOptions(block.options.filter((_, position) => position !== index));
    actions.focus(next === undefined ? id('add-option') : id(`option-${next.id}`));
  }

  function addOption(): void {
    const option = { id: crypto.randomUUID(), text: '', correct: false };
    withOptions([...block.options, option]);
    actions.focus(id(`option-${option.id}`));
  }

  const full = block.options.length >= limits.options;
  return (
    <Group label={t('builder.options')} describedBy={warnings.length === 0 ? undefined : warningId}>
      <ol className="flex flex-col gap-2">
        {block.options.map((option, index) => {
          const number = index + 1;
          return (
            <li key={option.id} className="flex items-center gap-2">
              <label className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-hover">
                <input
                  type={block.type === 'single_choice' ? 'radio' : 'checkbox'}
                  name={id('correct')}
                  checked={option.correct}
                  aria-label={t('builder.correct', { number })}
                  onChange={(event) => {
                    mark(index, event.target.checked);
                  }}
                  className="size-5 shrink-0"
                />
              </label>
              <input
                id={id(`option-${option.id}`)}
                type="text"
                value={option.text}
                dir="auto"
                aria-label={t('builder.option', { number })}
                onChange={(event) => {
                  withOptions(
                    block.options.map((entry, position) =>
                      position === index
                        ? { ...entry, text: cutToCodePoints(event.target.value, limits.option) }
                        : entry,
                    ),
                  );
                }}
                className={fieldClass}
              />
              <IconButton
                label={t('builder.removeOption', { number })}
                icon={<TrashIcon size={20} />}
                onClick={() => {
                  removeOption(index);
                }}
              />
            </li>
          );
        })}
      </ol>
      <Warnings id={warningId} messages={warnings} />
      <div>
        <ActionButton
          busy={false}
          unavailable={full}
          unavailableReason={full ? t('builder.optionLimit') : undefined}
          onClick={addOption}
          className={quietButtonClass}
          id={id('add-option')}
        >
          {t('builder.addOption')}
        </ActionButton>
      </div>
      {block.type === 'multiple_choice' ? (
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-strong">{t('builder.scoring')}</legend>
          {(['all_or_nothing', 'partial', 'one_error'] as const).map((scoring) => (
            <label key={scoring} className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name={id('scoring')}
                checked={block.scoring === scoring}
                onChange={() => {
                  actions.change({ ...block, scoring });
                }}
                className="size-5"
              />
              {t(`builder.${scoring}`)}
            </label>
          ))}
        </fieldset>
      ) : null}
    </Group>
  );
}

function AnswersEditor({
  block,
  context,
  actions,
}: {
  readonly block: Extract<Block, { readonly type: 'short_text' }>;
  readonly context: BlockContext;
  readonly actions: BlockActions;
}): ReactElement {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const warnings = useProblemText(context.problems)(answerProblems);
  const warningId = useId();
  const inputId = focusId(context.prefix, block.id, 'answer-input');
  const full = block.acceptedAnswers.length >= limits.acceptedAnswers;

  function add(): void {
    if (typed.trim() === '' || full) {
      return;
    }
    actions.change({ ...block, acceptedAnswers: [...block.acceptedAnswers, typed] });
    setTyped('');
  }

  return (
    <Group label={t('builder.acceptedAnswers')}>
      <ComparisonProfile block={block} onChange={actions.change} />
      {block.acceptedAnswers.length === 0 ? null : (
        <ul className="flex flex-wrap gap-2">
          {block.acceptedAnswers.map((answer, index) => (
            <li
              key={`${String(index)}:${answer}`}
              className="inline-flex max-w-full items-center gap-2 rounded-md bg-accent-soft ps-3"
            >
              <span dir="auto" className="min-w-0 break-words">
                {answer}
              </span>
              <IconButton
                label={t('builder.removeAnswer', { answer })}
                icon={<TrashIcon size={20} />}
                onClick={() => {
                  actions.change({
                    ...block,
                    acceptedAnswers: block.acceptedAnswers.filter((_, position) => position !== index),
                  });
                  actions.focus(inputId);
                }}
              />
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-0 grow flex-col gap-1">
          <label htmlFor={inputId}>{t('builder.newAnswer')}</label>
          <input
            id={inputId}
            type="text"
            value={typed}
            dir="auto"
            aria-describedby={warnings.length === 0 ? undefined : warningId}
            onChange={(event) => {
              setTyped(cutToCodePoints(event.target.value, limits.acceptedAnswer));
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                add();
              }
            }}
            className={fieldClass}
          />
        </div>
        <ActionButton
          busy={false}
          unavailable={full}
          unavailableReason={full ? t('builder.answerLimit') : undefined}
          onClick={add}
          className={quietButtonClass}
        >
          {t('builder.addAnswer')}
        </ActionButton>
      </div>
      <Warnings id={warningId} messages={warnings} />
    </Group>
  );
}

function uploadRefusal(t: TFunction, upload: PictureUpload['upload']): string | null {
  const state = upload.snapshot();
  if (state.kind === 'tooLarge') {
    return t('builder.pictureTooLarge');
  }
  if (state.kind === 'wrongType') {
    return t('builder.pictureType');
  }
  if (state.kind !== 'refused') {
    return null;
  }
  switch (state.error.code) {
    case 'payload_too_large':
      return t('builder.pictureTooLarge');
    case 'unsupported_media_type':
      return t('builder.pictureType');
    case 'quota_exceeded':
      return t('builder.storageFull');
    case 'email_not_verified':
      return t('confirmationPrompt.upload');
    default:
      return refusalText(t, state.error, state.retryAfter, undefined);
  }
}

function FocusedAlert({ message }: { readonly message: string }): ReactElement {
  const element = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    element.current?.focus();
  }, []);
  return (
    <p ref={element} role="alert" tabIndex={-1} className="text-danger outline-none">
      {message}
    </p>
  );
}

function UploadRow({
  entry,
  actions,
}: {
  readonly entry: PictureUpload;
  readonly actions: BlockActions;
}): ReactElement {
  const { t } = useTranslation();
  const state = useSyncExternalStore(entry.upload.subscribe, entry.upload.snapshot);
  const refusal = uploadRefusal(t, entry.upload);
  if (refusal !== null) {
    return (
      <li className="flex flex-wrap items-center gap-2">
        <FocusedAlert message={refusal} />
        <CloseButton
          label={t('builder.close')}
          onClick={() => {
            actions.dismissUpload(entry.key);
          }}
        />
      </li>
    );
  }
  const name = entry.upload.file.name;
  return (
    <li className="flex flex-col gap-1">
      <p className="text-small break-words text-text-muted">
        <span dir="auto">{t('builder.pictureUploading', { filename: name })}</span>
      </p>
      <progress
        aria-label={t('builder.pictureUploading', { filename: name })}
        value={state.kind === 'uploading' ? state.loaded : 1}
        max={state.kind === 'uploading' ? (state.total ?? entry.upload.file.size) : 1}
        className="w-full"
      />
    </li>
  );
}

function BlockResources({
  block,
  context,
}: {
  readonly block: Block;
  readonly context: BlockContext;
}): ReactElement | null {
  const resources = (block.resourceIds ?? []).flatMap((id) => context.resources.get(id) ?? []);
  return resources.length > 0 ? <TaskResources resources={resources} /> : null;
}

function PicturesEditor({
  block,
  context,
  actions,
}: {
  readonly block: QuestionBlock;
  readonly context: BlockContext;
  readonly actions: BlockActions;
}): ReactElement | null {
  const { t } = useTranslation();
  const fileInput = useRef<HTMLInputElement>(null);
  const addId = focusId(context.prefix, block.id, 'add-picture');
  if (block.imageIds.length === 0 && context.uploads.length === 0 && !context.canAddPictures) {
    return null;
  }
  const full = block.imageIds.length + context.uploads.length >= limits.images;

  function removePicture(index: number): void {
    const attachmentId = block.imageIds[index];
    if (attachmentId === undefined) {
      return;
    }
    const next = block.imageIds[index + 1];
    actions.removePicture(attachmentId);
    const fallback = context.canAddPictures ? addId : focusId(context.prefix, block.id, 'first');
    actions.focus(next === undefined ? fallback : focusId(context.prefix, block.id, `remove-picture-${next}`));
  }

  return (
    <div className="builder-question-images" role="group" aria-label={t('builder.pictures')}>
      <ul className="flex flex-wrap items-start gap-2">
        {block.imageIds.map((attachmentId, index) => {
          const image = context.images.get(attachmentId);
          const filename = image?.filename ?? '';
          const address =
            image?.url === null || image === undefined
              ? null
              : downloadAddress(attachmentId, image.url, context.origin);
          return (
            <li key={attachmentId} className="relative w-48 max-w-full self-start">
              {address === null ? (
                <p className="min-h-14 rounded-md border border-border bg-surface p-2 pe-12 text-small [overflow-wrap:anywhere] text-text-muted">
                  <bdi dir="auto">{t('builder.pictureSaving', { filename })}</bdi>
                </p>
              ) : (
                <img
                  src={address}
                  alt={filename}
                  onError={() => {
                    context.addressFailed(address);
                  }}
                  referrerPolicy="no-referrer"
                  className="h-32 w-full rounded-md border border-border bg-surface object-scale-down"
                />
              )}
              <span className="absolute end-0 top-0 flex">
                <Tooltip text={t('builder.removePicture', { filename })}>
                  <button
                    type="button"
                    id={focusId(context.prefix, block.id, `remove-picture-${attachmentId}`)}
                    aria-label={t('builder.removePicture', { filename })}
                    className="inline-flex size-11 items-center justify-center rounded-md picture-detach"
                    onClick={() => {
                      removePicture(index);
                    }}
                  >
                    <CrossIcon size={22} />
                  </button>
                </Tooltip>
              </span>
            </li>
          );
        })}
        {context.canAddPictures ? (
          <li>
            <button
              type="button"
              id={addId}
              aria-disabled={full}
              aria-label={t('builder.addPicture')}
              data-hint={t('builder.addPicture')}
              className="builder-inline-action picture-add aria-disabled:opacity-60"
              onClick={() => {
                if (!full) fileInput.current?.click();
              }}
            >
              <ImageIcon size={18} />
              {t('builder.pictureShort')}
            </button>
          </li>
        ) : null}
      </ul>
      {context.canAddPictures ? (
        <input
          ref={fileInput}
          type="file"
          disabled={full}
          accept="image/jpeg,image/png,image/webp,image/gif"
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.item(0) ?? null;
            event.target.value = '';
            if (file !== null && !full) {
              actions.addPicture(file);
            }
          }}
        />
      ) : null}
      {context.uploads.length === 0 ? null : (
        <ul className="flex flex-col gap-2">
          {context.uploads.map((entry) => (
            <UploadRow key={entry.key} entry={entry} actions={actions} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Explanation({
  block,
  context,
  actions,
}: {
  readonly block: QuestionBlock;
  readonly context: BlockContext;
  readonly actions: BlockActions;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const regionId = useId();
  return (
    <div className="builder-explanation">
      <div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={regionId}
          onClick={() => {
            setOpen((value) => !value);
          }}
          className="builder-inline-action"
        >
          <span className={`inline-flex shrink-0 text-icon ${open ? 'rotate-180' : ''}`}>
            <ChevronDownIcon size={18} />
          </span>
          {t('builder.explanation')}
        </button>
      </div>
      <div id={regionId} hidden={!open}>
        {open ? (
          <TextArea
            id={focusId(context.prefix, block.id, 'explanation')}
            label={t('builder.explanation')}
            hint={t('builder.explanationHint')}
            value={block.explanation}
            limit={limits.text}
            warnings={[]}
            onChange={(explanation) => {
              actions.change({ ...block, explanation });
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

function FileKinds({
  block,
  actions,
}: {
  readonly block: Extract<Block, { readonly type: 'file' }>;
  readonly actions: BlockActions;
}): ReactElement {
  const { t } = useTranslation();
  const selected = block.allowedExtensions ?? block.allowedKinds.flatMap(answerExtensions);
  const [expanded, setExpanded] = useState(false);

  function toggle(formats: readonly string[]): void {
    const remove = formats.every((format) => selected.includes(format));
    const next = fileKinds
      .flatMap(answerExtensions)
      .filter((format) => (formats.includes(format) ? !remove : selected.includes(format)));
    if (next.length === 0) return;
    const allowedKinds = fileKinds.filter((kind) => answerExtensions(kind).some((format) => next.includes(format)));
    actions.change({
      ...block,
      allowedKinds,
      allowedExtensions: next.length === allowedKinds.flatMap(answerExtensions).length ? undefined : next,
    });
  }

  return (
    <Group label={t('builder.allowedKinds')}>
      <div className="flex flex-wrap items-center gap-2 py-1">
        {fileKinds.map((kind) => {
          const formats = answerExtensions(kind);
          const count = formats.filter((format) => selected.includes(format)).length;
          const partial = count > 0 && count < formats.length;
          return (
            <button
              key={kind}
              type="button"
              aria-pressed={partial ? 'mixed' : count > 0}
              aria-disabled={count === formats.length && count === selected.length}
              className="answer-format"
              onClick={() => {
                toggle(formats);
              }}
            >
              {t(`builder.kinds.${kind}`)}
              {partial ? ' · ' + t('builder.formatCount', { count, total: formats.length }) : null}
            </button>
          );
        })}
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-2 px-1 text-small text-accent-text hover:underline"
          aria-expanded={expanded}
          onClick={() => {
            setExpanded(!expanded);
          }}
        >
          {t(expanded ? 'builder.hideFormats' : 'builder.chooseFormats')}
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d={expanded ? 'M3 10l5-5 5 5' : 'M3 6l5 5 5-5'} stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
      </div>
      {expanded ? (
        <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
          {fileKinds.map((kind) => {
            const formats = answerExtensions(kind);
            if (formats.length === 1) return null;
            const label = t(`builder.kinds.${kind}`);
            return (
              <div key={kind} role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
                <span className="w-full text-small text-text-muted tablet:w-28">{label}</span>
                {formats.map((extension) => (
                  <button
                    key={extension}
                    type="button"
                    aria-pressed={selected.includes(extension)}
                    aria-disabled={selected.includes(extension) && selected.length === 1}
                    className="answer-format"
                    onClick={() => {
                      toggle([extension]);
                    }}
                  >
                    {extension.slice(1).toUpperCase()}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      ) : null}
    </Group>
  );
}

function QuestionEditor({
  block,
  context,
  actions,
}: {
  readonly block: QuestionBlock;
  readonly context: BlockContext;
  readonly actions: BlockActions;
}): ReactElement {
  const { t } = useTranslation();
  const problemText = useProblemText(context.problems);
  const id = (part: string): string => focusId(context.prefix, block.id, part);
  return (
    <div className="flex flex-col gap-4">
      <div className="builder-question-prompt">
        <TextArea
          id={id('first')}
          label={t('builder.prompt')}
          rows={3}
          hintOnFocus
          hint={t('builder.markdownHint')}
          value={block.prompt}
          limit={limits.text}
          warnings={problemText(['prompt_missing'])}
          onChange={(prompt) => {
            actions.change({ ...block, prompt });
          }}
        />
        <PicturesEditor block={block} context={context} actions={actions} />
        <BlockResources block={block} context={context} />
      </div>
      {isChoice(block) ? <OptionsEditor block={block} context={context} actions={actions} /> : null}
      {'structure' in block ? (
        <StructuredEditor
          kind={block.type}
          value={block.structure}
          onChange={(structure) => {
            actions.change({ ...block, structure });
          }}
          error={problemText(['structure_invalid'])[0]}
        />
      ) : null}
      {block.type === 'short_text' ? <AnswersEditor block={block} context={context} actions={actions} /> : null}
      {block.type === 'short_number' ? (
        <div className="flex flex-wrap gap-4">
          <TextInput
            id={id('value')}
            label={t('builder.value')}
            value={block.value}
            limit={limits.decimal}
            inputMode="decimal"
            warnings={problemText(['value_invalid'])}
            onChange={(value) => {
              actions.change({ ...block, value });
            }}
          />
          <TextInput
            id={id('tolerance')}
            label={t('builder.tolerance')}
            value={block.tolerance}
            limit={limits.decimal}
            inputMode="decimal"
            warnings={problemText(['tolerance_invalid'])}
            onChange={(tolerance) => {
              actions.change({ ...block, tolerance });
            }}
          />
        </div>
      ) : null}
      {block.type === 'file' ? (
        <>
          <FileKinds block={block} actions={actions} />
          <label className="answer-setting min-h-11 cursor-pointer text-strong">
            {t('builder.allowTextAnswer')}
            <input
              type="checkbox"
              className="answer-check"
              checked={block.allowTextAnswer ?? false}
              onChange={(event) => {
                actions.change({ ...block, allowTextAnswer: event.target.checked });
              }}
            />
          </label>
        </>
      ) : null}
      <div className="builder-answer-controls">
        <IntegerField
          id={id('points')}
          label={t('builder.points')}
          value={block.points}
          range={limits.points}
          rangeMessage={t('builder.pointsRange')}
          onChange={(points) => {
            actions.change(withPoints(block, points));
          }}
        />
        {block.type === 'long_text' ? (
          <IntegerField
            id={id('max-length')}
            label={t('builder.maxLengthShort')}
            value={block.maxLength}
            range={limits.maxLength}
            rangeMessage={t('builder.maxLengthRange')}
            onChange={(maxLength) => {
              actions.change({ ...block, maxLength });
            }}
          />
        ) : null}
        {block.type === 'file' ? (
          <IntegerField
            id={id('max-files')}
            label={t('builder.maxFiles')}
            value={block.maxFiles}
            range={limits.maxFiles}
            rangeMessage={t('builder.maxFilesRange')}
            onChange={(maxFiles) => {
              actions.change({ ...block, maxFiles });
            }}
          />
        ) : null}
      </div>
      <Explanation block={block} context={context} actions={actions} />
    </div>
  );
}

function MaterialEditor({
  block,
  context,
  actions,
}: {
  readonly block: Extract<Block, { readonly type: 'material' }>;
  readonly context: BlockContext;
  readonly actions: BlockActions;
}): ReactElement {
  const { t } = useTranslation();
  const material = context.materials.get(block.materialId);
  const url = material?.url ?? null;
  const address =
    material === undefined || url === null ? null : downloadAddress(material.attachmentId, url, context.origin);
  const pendingId = useId();
  const pending = address === null;
  return (
    <div className="flex flex-col items-start gap-2">
      {material === undefined ? null : (
        <div className="flex flex-col gap-1">
          <p dir="auto" className="text-strong break-words">
            {material.title}
          </p>
          <p dir="auto" className="text-small break-words text-text-muted">
            {material.filename}
          </p>
          {material.deleted ? <p className="text-small text-warning">{t('builder.materialDeleted')}</p> : null}
          <div className="self-start">
            <Tooltip text={t('builder.download')}>
              <a
                href={address ?? undefined}
                download={pending ? undefined : material.filename}
                role={pending ? 'link' : undefined}
                tabIndex={pending ? 0 : undefined}
                aria-disabled={pending ? 'true' : undefined}
                aria-describedby={pending ? pendingId : undefined}
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
                aria-label={t('builder.download')}
                className={`${backButtonClass} self-start aria-disabled:hover:bg-transparent`}
              >
                <DownloadIcon size={20} />
              </a>
            </Tooltip>
          </div>
          {pending ? (
            <span id={pendingId} className="sr-only">
              {t('builder.downloadPending')}
            </span>
          ) : null}
        </div>
      )}
      <button
        id={focusId(context.prefix, block.id, 'first')}
        type="button"
        onClick={(event) => {
          actions.chooseMaterial(event.currentTarget);
        }}
        className={quietButtonClass}
      >
        {t('builder.changeMaterial')}
      </button>
    </div>
  );
}

export function BlockCard({
  block,
  context,
  actions,
  notice = null,
  problem = null,
}: {
  readonly block: Block;
  readonly context: BlockContext;
  readonly actions: BlockActions;
  readonly notice?: ReactNode;
  readonly problem?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const problemText = useProblemText(context.problems);
  const id = (part: string): string => focusId(context.prefix, block.id, part);
  const headingId = id('heading');
  const first = context.index === 0;
  const last = context.index === context.count - 1;

  return (
    <section
      aria-labelledby={headingId}
      data-reorder-item=""
      className={`builder-question-block flex flex-col gap-4 rounded-lg p-4 ${liftedItemClass}`}
    >
      <div className="builder-block-controls">
        {context.count > 1 && (
          <span
            aria-hidden="true"
            data-hint={t('builder.drag')}
            data-drag-handle=""
            onPointerDown={actions.startDrag}
            className="builder-drag-handle inline-flex min-h-11 cursor-grab touch-none items-center justify-center rounded-lg text-icon select-none hover:bg-hover"
          >
            ⠿
          </span>
        )}
        <h2 id={headingId} tabIndex={-1} className="min-w-0 grow font-serif text-strong outline-none">
          {t('builder.blockHeading', { position: context.index + 1, type: t(`builder.types.${block.type}`) })}
        </h2>
        <div className="shrink-0">
          <ActionMenu
            label={t('builder.blockActions', { position: context.index + 1, type: t(`builder.types.${block.type}`) })}
            buttonId={id('actions')}
            unavailable={false}
            align="fit"
            items={[
              ...(!first
                ? [
                    {
                      label: t('builder.moveBlockUp'),
                      onChoose: (): void => {
                        actions.move(-1, 'actions');
                      },
                    },
                  ]
                : []),
              ...(!last
                ? [
                    {
                      label: t('builder.moveBlockDown'),
                      onChoose: (): void => {
                        actions.move(1, 'actions');
                      },
                    },
                  ]
                : []),
              {
                label: t('builder.duplicate'),
                unavailable: context.full,
                ...(context.full && context.fullHint !== undefined ? { hint: context.fullHint } : {}),
                onChoose: actions.duplicate,
              },
              ...(actions.saveToBank === undefined
                ? []
                : [{ label: t('builder.saveToBank'), onChoose: actions.saveToBank }]),
              { label: t('builder.delete'), danger: true, onChoose: actions.remove },
            ]}
          >
            <MoreIcon />
          </ActionMenu>
        </div>
      </div>
      <div
        role="status"
        className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-border px-4 py-3 empty:hidden"
      >
        {notice}
      </div>
      {problem}
      {block.type === 'instruction' ? (
        <TextArea
          id={id('first')}
          label={t('builder.text')}
          hintOnFocus
          hint={t('builder.markdownHint')}
          value={block.text}
          limit={limits.text}
          rows={6}
          warnings={problemText(['text_missing'])}
          onChange={(text) => {
            actions.change({ ...block, text });
          }}
        />
      ) : null}
      {block.type === 'instruction' ? <BlockResources block={block} context={context} /> : null}
      {block.type === 'material' ? <MaterialEditor block={block} context={context} actions={actions} /> : null}
      {isQuestion(block) ? <QuestionEditor block={block} context={context} actions={actions} /> : null}
    </section>
  );
}
