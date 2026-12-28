import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactElement, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useBlocker, useParams } from 'react-router';

import { BackButton } from '../../../components/ui/BackButton.tsx';
import { ModalDialog } from '../../../components/ui/Dialog.tsx';
import {
  FormActions,
  SelectChevron,
  fieldClass,
  primaryButtonClass,
  quietButtonClass,
  selectClass,
} from '../../../components/ui/Form.tsx';
import { DelayedLoading, LoadFailed } from '../../../components/ui/LoadState.tsx';
import { Page } from '../../../components/ui/Page.tsx';
import { apiErrorFrom, asApiError, useApiClient } from '../../../lib/api/client.ts';
import { useSession, useSignedInAccount } from '../../../lib/api/session.ts';
import { useFeatureTexts } from '../../../lib/i18n/featureTexts.ts';
import { ConfirmEmailPrompt } from '../../homework/IssueAssignment.tsx';
import { libraryTextLoaders } from '../texts.ts';
import { BoardSurface } from './BoardSurface.tsx';
import {
  type BoardShape,
  type BoardSnapshot,
  type DrawTool,
  addPage,
  newShape,
  parseSnapshot,
  withShapes,
} from './snapshot.ts';

const backAddress = '/homework/library?view=boards';
const tools: readonly DrawTool[] = ['select', 'pen', 'text', 'rectangle', 'ellipse'];

interface Board {
  readonly title: string;
  readonly revision: number;
  readonly snapshot: BoardSnapshot;
}

function Editor({ board, id }: { readonly board: Board; readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const queries = useQueryClient();
  const me = useSignedInAccount();
  const session = useSession();
  const epoch = session.currentEpoch();
  const [saved, setSaved] = useState(board);
  const [title, setTitle] = useState(board.title);
  const [snapshot, setSnapshot] = useState(board.snapshot);
  const [page, setPage] = useState(0);
  const [tool, setTool] = useState<DrawTool>('select');
  const [selected, setSelected] = useState<string | null>(null);
  const [state, setState] = useState<'editing' | 'saving' | 'saved' | 'conflict' | 'failed'>('editing');
  const request = useRef<AbortController | null>(null);
  const dirty = title !== saved.title || snapshot !== saved.snapshot;
  const busy = state === 'saving';
  const leaveHeading = useId();
  const keepEditing = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement>(null);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (!dirty || currentLocation.pathname === nextLocation.pathname) return false;
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return true;
  });

  const shapes = snapshot.pages[page]?.content.shapes ?? [];
  const chosen = shapes.find((shape) => shape.id === selected);

  useEffect(
    () => (): void => {
      request.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return (): void => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]);

  function change(shapes: readonly BoardShape[]): void {
    if (!busy) setSnapshot((draft) => withShapes(draft, page, shapes));
  }

  function openPage(index: number): void {
    setPage(index);
    setSelected(null);
  }

  async function save(): Promise<void> {
    const name = title.trim();
    const ownsRequest = (): boolean => {
      const current = session.snapshot();
      return current.kind === 'signedIn' && current.me.id === me.id && session.currentEpoch() === epoch;
    };
    if (name === '' || !dirty || request.current !== null || !ownsRequest()) return;
    const controller = new AbortController();
    request.current = controller;
    setState('saving');
    try {
      const { data, response } = await client.PUT('/api/v1/library/whiteboards/{id}', {
        params: { path: { id } },
        signal: controller.signal,
        body: { revision: saved.revision, title: name, snapshot },
      });
      if (controller.signal.aborted || !ownsRequest()) return;
      if (data === undefined) {
        setState(response.status === 409 ? 'conflict' : 'failed');
        return;
      }
      const current = { title: name, snapshot, revision: data.revision };
      setTitle(name);
      setSaved(current);
      queries.setQueryData(['library', 'whiteboard', me.id, id], current);
      void queries.invalidateQueries({ queryKey: ['library', 'whiteboards', me.id] });
      setState('saved');
    } catch {
      if (!controller.signal.aborted && ownsRequest()) setState('failed');
    } finally {
      request.current = null;
    }
  }

  return (
    <Page
      width="fluid"
      headingText={saved.title}
      back={<BackButton to={backAddress} label={t('library.boardBack')} />}
      action={
        <button
          type="button"
          disabled={busy || !dirty || title.trim() === ''}
          className={primaryButtonClass}
          onClick={() => void save()}
        >
          {t('library.save')}
        </button>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="flex w-full max-w-80 flex-col gap-1 text-label">
            {t('library.title')}
            <input
              className={fieldClass}
              value={title}
              maxLength={200}
              onChange={(event) => {
                setTitle(event.target.value);
              }}
              disabled={busy}
            />
          </label>
          <div aria-label={t('library.boardTools')} className="flex flex-wrap gap-1" role="group">
            {tools.map((item) => (
              <button
                type="button"
                key={item}
                disabled={busy}
                aria-pressed={tool === item}
                onClick={() => {
                  setTool(item);
                }}
                className={`${quietButtonClass} aria-pressed:border-accent aria-pressed:bg-accent-soft`}
              >
                {t(`library.boardTool.${item}`)}
              </button>
            ))}
            {tool === 'select' || tool === 'pen' ? null : (
              <button
                type="button"
                className={quietButtonClass}
                disabled={busy}
                onClick={() => {
                  const shape = newShape(shapes, tool, { x: 560, y: 320 }, t('library.boardNewText'));
                  change([...shapes, shape]);
                  setSelected(shape.id);
                  setTool('select');
                }}
              >
                {t('library.boardAddObject')}
              </button>
            )}
          </div>
        </div>
        <BoardSurface
          key={page}
          label={t('library.boardCanvas')}
          shapes={shapes}
          tool={tool}
          selected={selected}
          newText={t('library.boardNewText')}
          busy={busy}
          onChoose={setSelected}
          onShapes={change}
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={quietButtonClass}
            disabled={page === 0}
            onClick={() => {
              openPage(page - 1);
            }}
          >
            {t('library.boardPrevious')}
          </button>
          <span className="text-small">{t('library.boardPage', { page: page + 1, total: snapshot.pages.length })}</span>
          <button
            type="button"
            className={quietButtonClass}
            disabled={page >= snapshot.pages.length - 1}
            onClick={() => {
              openPage(page + 1);
            }}
          >
            {t('library.boardNext')}
          </button>
          <button
            type="button"
            className={quietButtonClass}
            disabled={snapshot.pages.length >= 32 || busy}
            onClick={() => {
              setSnapshot(addPage(snapshot));
              openPage(snapshot.pages.length);
            }}
          >
            {t('library.boardAddPage')}
          </button>
        </div>
        {shapes.length === 0 ? null : (
          <div className="flex max-w-xl flex-col gap-2">
            <label className="flex flex-col gap-1 text-label">
              {t('library.boardObject')}
              <span className="relative w-full">
                <select
                  className={selectClass}
                  value={selected ?? ''}
                  onChange={(event) => {
                    setSelected(event.target.value || null);
                  }}
                  disabled={busy}
                >
                  <option value="">{t('library.boardNoObject')}</option>
                  {shapes.map((shape, index) => (
                    <option value={shape.id} key={shape.id}>
                      {t(`library.boardShape.${shape.type}`, { number: index + 1 })}
                      {shape.props.text === undefined || shape.props.text === ''
                        ? ''
                        : ` · ${shape.props.text.slice(0, 65)}`}
                    </option>
                  ))}
                </select>
                <SelectChevron />
              </span>
            </label>
            {chosen?.props.text === undefined ? null : (
              <label className="flex flex-col gap-1 text-label">
                {t('library.boardObjectText')}
                <textarea
                  className={fieldClass}
                  value={chosen.props.text}
                  disabled={busy || chosen.isLocked}
                  onChange={(event) => {
                    const text = event.target.value;
                    change(
                      shapes.map((shape) =>
                        shape.id === chosen.id ? { ...shape, props: { ...shape.props, text } } : shape,
                      ),
                    );
                  }}
                />
              </label>
            )}
            {chosen === undefined ? null : (
              <button
                type="button"
                className={quietButtonClass}
                disabled={busy || chosen.isLocked}
                onClick={() => {
                  change(shapes.filter((shape) => shape.id !== chosen.id));
                  setSelected(null);
                }}
              >
                {t('library.boardDeleteObject')}
              </button>
            )}
          </div>
        )}
        {state === 'conflict' || state === 'failed' ? (
          <p role="alert" className="text-danger">
            {t(state === 'conflict' ? 'library.boardConflict' : 'library.boardFailed')}
          </p>
        ) : (
          <p role="status" className="min-h-5 text-small text-text-muted">
            {busy
              ? t('library.boardSaving')
              : dirty
                ? t('library.boardUnsaved')
                : state === 'saved'
                  ? t('library.boardSaved')
                  : ''}
          </p>
        )}
      </div>
      <ModalDialog
        open={blocker.state === 'blocked'}
        busy={false}
        labelledBy={leaveHeading}
        returnFocus={returnFocus}
        initialFocus={keepEditing}
        onClose={() => {
          blocker.reset?.();
        }}
      >
        <div className="flex flex-col gap-3">
          <h2 id={leaveHeading} className="text-heading">
            {t('library.boardLeaveTitle')}
          </h2>
          <p>{t('library.boardLeaveBody')}</p>
          <FormActions>
            <button
              ref={keepEditing}
              type="button"
              className={primaryButtonClass}
              onClick={() => {
                blocker.reset?.();
              }}
            >
              {t('library.boardKeepEditing')}
            </button>
            <button
              type="button"
              className={quietButtonClass}
              onClick={() => {
                blocker.proceed?.();
              }}
            >
              {t('library.boardLeave')}
            </button>
          </FormActions>
        </div>
      </ModalDialog>
    </Page>
  );
}

export function BoardEditorPage(): ReactElement {
  const { t } = useTranslation();
  const { boardId = '' } = useParams();
  const client = useApiClient();
  const me = useSignedInAccount();
  const texts = useFeatureTexts('library', libraryTextLoaders);
  const board = useQuery({
    queryKey: ['library', 'whiteboard', me.id, boardId],
    enabled: me.state === 'active' && me.email_verified,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnMount: 'always',
    queryFn: async ({ signal }): Promise<Board> => {
      const { data, error, response } = await client.GET('/api/v1/library/whiteboards/{id}', {
        params: { path: { id: boardId } },
        signal,
      });
      if (data === undefined) throw apiErrorFrom(response.status, error);
      const snapshot = parseSnapshot(data.snapshot);
      if (snapshot === null) throw asApiError(undefined);
      return { snapshot, title: data.title, revision: data.revision };
    },
  });
  if (
    texts.ready &&
    board.isFetchedAfterMount &&
    !board.isError &&
    board.data !== undefined &&
    me.state === 'active' &&
    me.email_verified
  ) {
    return <Editor key={`${me.id}:${boardId}`} id={boardId} board={board.data} />;
  }
  return (
    <Page
      width="fluid"
      {...(texts.ready ? { headingText: t('library.boardEditor') } : {})}
      title="page.library"
      back={texts.ready ? <BackButton to={backAddress} label={t('library.boardBack')} /> : null}
    >
      {texts.failed ? (
        <LoadFailed error={asApiError(undefined)} onRetry={texts.retry} />
      ) : !me.email_verified ? (
        <ConfirmEmailPrompt />
      ) : board.isError ? (
        <LoadFailed error={asApiError(board.error)} onRetry={() => void board.refetch()} />
      ) : (
        <DelayedLoading />
      )}
    </Page>
  );
}
