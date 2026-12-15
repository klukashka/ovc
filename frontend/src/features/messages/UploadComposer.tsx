import { type ReactElement, type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { ActionButton, errorMessage, fieldMessage } from '../../components/ui/Form.tsx';
import { AttachIcon } from '../../components/ui/icons.tsx';
import { useFocusAfterRemovedRow } from '../../components/ui/liveRows.ts';
import { extensionTile } from '../../lib/files/extension.ts';
import type { Language } from '../../lib/i18n/resources.ts';
import { fileSize } from './Attachments.tsx';
import { CloseIcon, FileIcon } from './icons.tsx';
import type { UploadItem } from './UploadQueue.ts';
import type { ChatTexts } from './translations.ts';

function UploadFailure({ item, texts }: { readonly item: UploadItem; readonly texts: ChatTexts }): ReactElement | null {
  const { t } = useTranslation();
  const notice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (item.state === 'failed') notice.current?.focus();
  }, [item.state]);
  return item.error === null ? null : (
    <p ref={notice} role="alert" tabIndex={-1} className="min-w-0 text-danger wrap-anywhere">
      {fieldMessage(t, item.error, 'file') ??
        (item.error.code === 'payload_too_large' ? texts.fileTooLarge : errorMessage(t, item.error, null))}
    </p>
  );
}

export const composerGlyphButtonClass =
  'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-icon hover:text-text aria-disabled:opacity-60 desktop:pointer-fine:w-10';

function named(template: string, name: string): string {
  return template.replace('{name}', () => name);
}

function splitName(name: string): { readonly base: string; readonly extension: string } {
  const dot = name.lastIndexOf('.');
  return dot <= 0 ? { base: name, extension: '' } : { base: name.slice(0, dot), extension: name.slice(dot) };
}

function UploadStatus({
  item,
  texts,
  language,
}: {
  readonly item: UploadItem;
  readonly texts: ChatTexts;
  readonly language: Language;
}): ReactElement {
  if (item.state === 'ready') {
    const tile = extensionTile(item.name);
    return (
      <span>
        {[fileSize(item.size, language), tile].filter((part) => part !== null).join(' · ')}
        <span className="sr-only"> {texts.uploaded}</span>
      </span>
    );
  }
  return <span>{texts.uploadingPercent.replace('{percent}', String(item.progress ?? 0))}</span>;
}

function UploadChip({
  item,
  texts,
  language,
  busy,
  remove,
  retry,
}: {
  readonly item: UploadItem;
  readonly texts: ChatTexts;
  readonly language: Language;
  readonly busy: boolean;
  readonly remove: (key: number) => void;
  readonly retry: (key: number) => boolean;
}): ReactElement {
  const removeButton = useRef<HTMLButtonElement>(null);
  const tile = extensionTile(item.name);
  const { base, extension } = splitName(item.name);
  const loading = item.state === 'uploading' || item.state === 'waiting';
  return (
    <li
      data-row={String(item.key)}
      className={`relative flex w-58 shrink-0 items-center gap-2.5 rounded-lg border py-2 pr-11 pl-2 tablet:w-62 ${
        item.state === 'failed' ? 'border-danger bg-surface' : 'border-border bg-surface'
      }`}
    >
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-md bg-accent text-label text-on-accent"
      >
        {tile ?? <FileIcon size={20} />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col text-small">
        <span dir="auto" title={item.name} className="flex min-w-0 text-strong">
          <span className="truncate">{base}</span>
          <span className="shrink-0">{extension}</span>
        </span>
        <span
          className={`flex min-w-0 items-center gap-x-1.5 text-text-muted ${
            item.state === 'failed' ? 'flex-wrap' : 'whitespace-nowrap'
          }`}
        >
          {item.state === 'failed' ? (
            <UploadFailure item={item} texts={texts} />
          ) : (
            <UploadStatus item={item} texts={texts} language={language} />
          )}
          {item.state === 'failed' ? (
            <button
              type="button"
              aria-label={named(texts.retryNamedUpload, item.name)}
              aria-disabled={busy}
              className="-my-2.5 inline-flex min-h-11 shrink-0 items-center text-button text-accent-text desktop:pointer-fine:-my-2 desktop:pointer-fine:min-h-10"
              onClick={() => {
                if (!busy && retry(item.key)) removeButton.current?.focus();
              }}
            >
              {texts.retryUpload}
            </button>
          ) : null}
        </span>
      </span>
      {loading ? (
        <>
          <progress max={100} value={item.progress ?? undefined} aria-label={item.name} className="sr-only" />
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-lg">
            <span
              className="absolute bottom-0 left-0 h-0.75 bg-accent"
              style={{ width: `${String(item.progress ?? 0)}%` }}
            />
          </span>
        </>
      ) : null}
      <button
        ref={removeButton}
        type="button"
        data-remove=""
        data-hint=""
        aria-label={named(texts.removeNamedFile, item.name)}
        aria-disabled={busy}
        className="absolute top-0 right-0 flex size-11 items-center justify-center"
        onClick={() => {
          if (!busy) remove(item.key);
        }}
      >
        <span className="flex size-6 items-center justify-center rounded-full bg-hover text-text">
          <CloseIcon size={14} />
        </span>
      </button>
    </li>
  );
}

export function UploadComposer({
  items,
  texts,
  confirmed,
  busy,
  unavailable,
  reason,
  choose,
  remove,
  retry,
  language,
  focusFallback,
  field,
  emoji,
  actions,
  editing,
}: {
  readonly focusFallback: RefObject<HTMLTextAreaElement | null>;
  readonly field: ReactNode;
  readonly emoji?: ReactNode;
  readonly actions: ReactNode;
  readonly editing: boolean;
  readonly items: readonly UploadItem[];
  readonly texts: ChatTexts;
  readonly confirmed: boolean;
  readonly busy: boolean;
  readonly unavailable: boolean;
  readonly reason: string | undefined;
  readonly choose: (files: readonly File[]) => void;
  readonly remove: (key: number) => void;
  readonly retry: (key: number) => boolean;
  readonly language: Language;
}): ReactElement {
  const picker = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useFocusAfterRemovedRow(
    list,
    items.map((item) => String(item.key)),
    '[data-remove]',
    focusFallback,
  );
  return (
    <div className="flex flex-col gap-2">
      {editing ? null : (
        <ul
          ref={list}
          className="-m-1 flex gap-2 overflow-x-auto p-1 empty:hidden max-tablet:-mb-2 max-tablet:pb-2 tablet:max-h-33 tablet:flex-wrap tablet:overflow-y-auto"
          aria-label={texts.attachments}
        >
          {items.map((item) => (
            <UploadChip
              key={item.key}
              item={item}
              texts={texts}
              language={language}
              busy={busy}
              remove={remove}
              retry={retry}
            />
          ))}
        </ul>
      )}
      {editing || confirmed ? null : <p className="text-small text-text-muted">{texts.confirmFiles}</p>}
      <div className="flex items-end gap-2">
        <div
          data-composer-shell=""
          className="flex min-w-0 flex-1 items-end rounded-md border border-border-strong bg-field focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus"
        >
          {editing || !confirmed ? null : (
            <>
              <input
                ref={picker}
                type="file"
                multiple
                tabIndex={-1}
                className="hidden"
                aria-label={texts.attach}
                onChange={(event) => {
                  choose(Array.from(event.target.files ?? []));
                  event.target.value = '';
                }}
              />
              <ActionButton
                hint
                type="button"
                className={composerGlyphButtonClass}
                busy={busy}
                unavailable={unavailable}
                unavailableReason={reason}
                label={texts.attach}
                onClick={() => {
                  if (!busy && !unavailable) picker.current?.click();
                }}
              >
                <AttachIcon size={20} />
              </ActionButton>
            </>
          )}
          {field}
          {emoji}
        </div>
        {actions}
      </div>
    </div>
  );
}
