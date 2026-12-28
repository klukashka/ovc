import {
  type InfiniteData,
  type UseInfiniteQueryResult,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { type DragEvent, type ReactElement, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { useDebouncedValue } from '../../app/clock.ts';
import { ActionMenu } from '../../components/ui/ActionMenu.tsx';
import { actionClass } from '../../components/ui/Actions.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { type ActionState, done, refusedBy, useAction } from '../../components/ui/action.ts';
import { FormAlert, SelectChevron, linkClass, quietButtonClass, selectClass } from '../../components/ui/Form.tsx';
import { FilterOffIcon, MoreIcon } from '../../components/ui/icons.tsx';
import { FocusedNotice } from '../../components/ui/LiveNotice.tsx';
import { useFocusAfterRemovedRow } from '../../components/ui/liveRows.ts';
import { DelayedLoading, LoadFailed, RefetchFailed, focusHeadingIfLost } from '../../components/ui/LoadState.tsx';
import { loadNextPage, useFocusOnFirstNewRow } from '../../components/ui/moreRows.ts';
import { Page } from '../../components/ui/Page.tsx';
import { SearchField } from '../../components/ui/SearchField.tsx';
import { refusalText } from '../../components/ui/Refusal.tsx';
import { ShowMoreButton } from '../../components/ui/ShowMoreButton.tsx';
import { type ApiError, asApiError, useApiClient } from '../../lib/api/client.ts';
import { useSession, useSignedInAccount } from '../../lib/api/session.ts';
import { downloadAddress } from '../../lib/files/downloadAddress.ts';
import { startDownload } from '../../lib/files/startDownload.ts';
import { useOpenFormRoute } from '../../components/ui/formRoute.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { NotFoundContent } from '../../routes/NotFoundPage.tsx';
import { issueAssignmentAddress } from '../homework/api.ts';
import {
  ConfirmEmailPrompt,
  CreateTaskMenu,
  IssuedNotice,
  homeworkTextLoaders,
  useIssuedResult,
} from '../homework/IssueAssignment.tsx';
import {
  type FolderNode,
  type Library,
  type LibraryFolder,
  type LibraryItem,
  type LibraryKind,
  cutToCodePoints,
  fetchFolders,
  fetchLibraryPage,
  folderTree,
  libraryFoldersKey,
  libraryKey,
  libraryListKey,
  libraryTaskAddress,
  searchTerm,
  titleLimit,
} from './api.ts';
import {
  DeleteDialog,
  type LibraryTarget,
  MoveDialog,
  NameDialog,
  type NameSubject,
  type RowControl,
  UploadDialog,
  UploadPromptDialog,
  libraryRowOpener,
  rowKey,
} from './LibraryDialogs.tsx';
import { type RowCommand, type RowHandlers, LibraryTable, templateAddress } from './LibraryTable.tsx';
import { LibraryTabs, type LibraryView, libraryAddress, libraryView } from './LibraryTabs.tsx';
import { MovedNotice } from './MovedNotice.tsx';
import { type Moved, forgetOwnTask } from './moveUndo.ts';
import { libraryTextLoaders } from './texts.ts';
import { LibraryUpload } from './upload.ts';
import { WhiteboardLibrary, useLibraryWhiteboards } from './WhiteboardLibrary.tsx';

const searchDelayMilliseconds = 300;

type OpenDialog =
  | { readonly kind: 'name'; readonly subject: NameSubject }
  | { readonly kind: 'move'; readonly target: LibraryTarget }
  | { readonly kind: 'delete'; readonly target: LibraryTarget }
  | { readonly kind: 'upload'; readonly upload: LibraryUpload }
  | { readonly kind: 'uploadPrompt' };

interface PendingFocus {
  readonly key: string;
  readonly listAt: number;
  readonly foldersAt: number;
}

interface Notice {
  readonly message: 'moved' | 'gone';
  readonly moved: Moved | null;
  readonly count: number;
  readonly view: string;
}

interface Alert {
  readonly message: string;
  readonly count: number;
  readonly view: string;
}

function libraryNotFound(error: ApiError, searching: boolean): boolean {
  return !searching && (error.code === 'not_found' || error.fieldCode('query.folder') !== undefined);
}

function actionRefusal(t: TFunction, state: ActionState): string | null {
  if (state.kind !== 'refused') {
    return null;
  }
  if (state.error.fieldCode('body') === 'too_many') {
    return t('library.tooMany');
  }
  return refusalText(t, state.error, state.retryAfter, undefined);
}

function FolderChoice({
  nodes,
  current,
  view,
}: {
  readonly nodes: readonly FolderNode[];
  readonly current: string | null;
  readonly view: LibraryView;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const selectId = useId();
  return (
    <div className="flex flex-col gap-1 desktop:hidden">
      <label htmlFor={selectId} className="text-label">
        {t('library.folderChoice')}
      </label>
      <span className="relative">
        <select
          id={selectId}
          value={current ?? ''}
          onChange={(event) => {
            void navigate(libraryAddress(view, event.target.value === '' ? null : event.target.value));
          }}
          className={selectClass}
        >
          <option value="">{t('library.allFolders')}</option>
          {nodes.map((node) => (
            <option key={node.folder.id} value={node.folder.id}>
              {node.path.map((folder) => folder.name).join(' / ')}
            </option>
          ))}
        </select>
        <SelectChevron />
      </span>
    </div>
  );
}

function Breadcrumbs({ library, view }: { readonly library: Library; readonly view: LibraryView }): ReactElement {
  const { t } = useTranslation();
  const ancestors = library.path.slice(0, -1);
  const last = library.path.at(-1);
  return (
    <nav aria-label={t('library.path')} className={last === undefined ? 'hidden min-w-0 desktop:block' : 'min-w-0'}>
      <ol className="flex flex-wrap items-center gap-1 text-small">
        <li>
          {last === undefined ? (
            <span aria-current="page">{t('library.allFolders')}</span>
          ) : (
            <Link to={libraryAddress(view)} className={linkClass}>
              {t('library.allFolders')}
            </Link>
          )}
        </li>
        {ancestors.map((entry) => (
          <li key={entry.id} className="flex items-center gap-1">
            <span aria-hidden="true">›</span>
            <Link to={libraryAddress(view, entry.id)} dir="auto" className={linkClass}>
              {entry.name}
            </Link>
          </li>
        ))}
        {last === undefined ? null : (
          <li className="flex items-center gap-1">
            <span aria-hidden="true">›</span>
            <span aria-current="page" dir="auto" className="break-words">
              {last.name}
            </span>
          </li>
        )}
      </ol>
    </nav>
  );
}

function LibrarySearch({
  urlQuery,
  input,
  onSearch,
}: {
  readonly urlQuery: string | null;
  readonly input: RefObject<HTMLInputElement | null>;
  readonly onSearch: (term: string | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const inputId = useId();
  const [typed, setTyped] = useState(urlQuery ?? '');
  const [synced, setSynced] = useState(urlQuery);
  const settled = useDebouncedValue(typed, searchDelayMilliseconds);
  const latestQuery = useRef(urlQuery);
  const latestSearch = useRef(onSearch);
  if (synced !== urlQuery) {
    setSynced(urlQuery);
    if (searchTerm(typed) !== urlQuery) {
      setTyped(urlQuery ?? '');
    }
  }

  useEffect(() => {
    latestQuery.current = urlQuery;
    latestSearch.current = onSearch;
  });

  useEffect(() => {
    const term = searchTerm(settled);
    if (term !== latestQuery.current) {
      latestSearch.current(term);
    }
  }, [settled]);

  return (
    <div className="flex w-full flex-col gap-1 desktop:ml-auto desktop:max-w-[360px]">
      <label htmlFor={inputId} className="text-label">
        {t('library.search')}
      </label>
      <SearchField
        inputRef={input}
        id={inputId}
        value={typed}
        placeholder={t('library.search')}
        clearLabel={t('library.clearSearchField')}
        autoComplete="off"
        onValueChange={(value) => {
          setTyped(value);
          if (searchTerm(value) === null && urlQuery !== null) {
            onSearch(null);
          }
        }}
      />
    </div>
  );
}

function EmptyLibrary({
  onChoose,
  onFile,
}: {
  readonly onChoose: () => void;
  readonly onFile: (file: File) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [over, setOver] = useState(false);

  function drop(event: DragEvent<HTMLElement>): void {
    event.preventDefault();
    setOver(false);
    const file = event.dataTransfer.files.item(0);
    if (file !== null) {
      onFile(file);
    }
  }

  return (
    <section className="flex flex-col items-start gap-3">
      <h2 className="text-heading">{t('library.emptyTitle')}</h2>
      <p>{t('library.emptyBody')}</p>
      <button
        type="button"
        data-drop-zone=""
        onClick={onChoose}
        onDragOver={(event): void => {
          if (event.dataTransfer.types.includes('Files')) {
            event.preventDefault();
            setOver(true);
          }
        }}
        onDragLeave={(): void => {
          setOver(false);
        }}
        onDrop={drop}
        className={`flex min-h-24 w-full items-center justify-center rounded-lg border border-dashed border-border-strong p-6 text-text-muted hover:bg-surface ${over ? 'bg-surface' : ''}`}
      >
        {t('library.upload')}
      </button>
    </section>
  );
}

function NoRows({
  searching,
  templatesOnly,
  folderActions,
  onClearSearch,
}: {
  readonly searching: boolean;
  readonly templatesOnly: boolean;
  readonly folderActions: ReactElement;
  readonly onClearSearch: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return searching ? (
    <EmptyState title={t('library.nothingFound')} sentence={t('library.nothingFoundBody')}>
      <button type="button" onClick={onClearSearch} className={actionClass}>
        <FilterOffIcon />
        {t('library.clearSearch')}
      </button>
    </EmptyState>
  ) : templatesOnly ? (
    <EmptyState title={t('library.templatesEmpty')} sentence={t('library.templatesHint')} />
  ) : (
    <EmptyState title={t('library.emptyFolder')} sentence={t('library.emptyFolderBody')}>
      {folderActions}
    </EmptyState>
  );
}

function ListBody({
  list,
  view,
  searching,
  folders,
  items,
  empty,
  noRows,
  handlers,
}: {
  readonly list: UseInfiniteQueryResult<InfiniteData<Library>>;
  readonly view: LibraryView;
  readonly searching: boolean;
  readonly folders: readonly LibraryFolder[];
  readonly items: readonly LibraryItem[];
  readonly empty: ReactElement | null;
  readonly noRows: ReactElement | null;
  readonly handlers: RowHandlers;
}): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const rowKeys = [
    ...folders.map((child) => rowKey({ kind: 'folder', folder: child })),
    ...items.map((item) => rowKey({ kind: 'item', item })),
  ];
  const { listRef, loadingMore } = useFocusOnFirstNewRow<HTMLTableSectionElement>(
    rowKeys.length,
    '[data-row-link]',
    list.isFetching,
  );
  useFocusAfterRemovedRow(listRef, rowKeys, '[data-row-link]');

  if (list.isPending) {
    return <DelayedLoading />;
  }
  if (list.data === undefined) {
    return (
      <LoadFailed
        error={asApiError(list.error)}
        onRetry={() => {
          void list.refetch();
        }}
      />
    );
  }
  if (empty !== null) {
    return empty;
  }
  const hasRows = folders.length > 0 || items.length > 0;
  return (
    <div className="flex flex-col gap-4">
      {hasRows ? (
        <LibraryTable
          label={searching ? t('library.searchResults') : t('library.list')}
          folders={folders}
          items={items}
          me={me}
          bodyRef={listRef}
          handlers={handlers}
          view={view}
        />
      ) : (
        noRows
      )}
      {list.hasNextPage ? (
        <ShowMoreButton
          busy={list.isFetchingNextPage}
          onMore={() => {
            loadingMore();
            void loadNextPage(list);
          }}
        />
      ) : null}
    </div>
  );
}

interface DuplicateAnswer {
  readonly data: { readonly id: string } | undefined;
  readonly error: unknown;
  readonly response: Response;
}

export function LibraryPage(): ReactElement {
  const { t } = useTranslation();
  const texts = useFeatureTexts('library', libraryTextLoaders);
  const homeworkTexts = useFeatureTexts('homework', homeworkTextLoaders);
  const me = useSignedInAccount();
  const openIssue = useOpenFormRoute(me.id);
  const session = useSession();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = libraryView(params);
  const boardsOnly = view === 'boards';
  const canListBoards = me.state === 'active' && me.email_verified;
  const folder = params.get('folder');
  const urlQuery = params.get('q');
  const search = urlQuery === null ? null : searchTerm(urlQuery);
  const searching = search !== null;
  const includeBoards = canListBoards && (boardsOnly || (view === 'all' && (folder === null || searching)));
  const boards = useLibraryWhiteboards(me.id, search, includeBoards);
  const listFolder = searching ? null : folder;
  const kind: LibraryKind | undefined = view === 'templates' ? 'template' : view === 'files' ? 'material' : undefined;
  const listKey = libraryListKey(listFolder, search, kind);
  const opener = useRef<HTMLElement | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const pendingFocus = useRef<PendingFocus | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [alert, setAlert] = useState<Alert | null>(null);
  const issuedId = useIssuedResult();
  const [issued, setIssued] = useState<{ readonly issueId: string; readonly count: number } | null>(() =>
    issuedId === null ? null : { issueId: issuedId, count: 1 },
  );
  const [busyRow, setBusyRow] = useState<string | null>(null);
  const rowAction = useAction();
  const currentUpload = useRef<LibraryUpload | null>(null);
  const shownView = useRef<string | null>(null);
  const createAction = useAction();

  const list = useInfiniteQuery({
    queryKey: listKey,
    queryFn: ({ pageParam, signal }) =>
      fetchLibraryPage(
        client,
        { folder: listFolder, search, ...(kind === undefined ? {} : { kind }) },
        pageParam,
        signal,
      ),
    enabled: !boardsOnly,
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    retry: false,
  });
  const folders = useQuery({
    queryKey: libraryFoldersKey,
    queryFn: ({ signal }) => fetchFolders(client, signal),
    enabled: !boardsOnly,
    retry: false,
  });
  const nodes = folderTree(folders.data ?? []);
  const firstPage = list.data?.pages[0];
  const childFolders = searching ? [] : (firstPage?.folders ?? []);
  const items: readonly LibraryItem[] = list.data?.pages.flatMap((page) => page.items) ?? [];
  const listError = list.isError ? asApiError(list.error) : null;
  const notFound = listError !== null && list.data === undefined && libraryNotFound(listError, searching);
  const viewKey = `${view}\n${listFolder ?? ''}\n${search ?? ''}`;
  if (notice !== null && notice.view !== viewKey) {
    setNotice(null);
  }

  useEffect(() => {
    const pending = pendingFocus.current;
    if (pending === null || focusRequest === 0) {
      return;
    }
    if (list.dataUpdatedAt < pending.listAt || folders.dataUpdatedAt < pending.foldersAt) {
      return;
    }
    pendingFocus.current = null;
    const row = document.querySelector<HTMLElement>(
      `main tbody [data-row="${CSS.escape(pending.key)}"] [data-row-link]`,
    );
    if (row === null) {
      focusHeadingIfLost();
    } else {
      row.focus();
    }
  }, [focusRequest, list.dataUpdatedAt, folders.dataUpdatedAt]);

  useEffect(() => {
    if (shownView.current === null || shownView.current === viewKey) {
      shownView.current = viewKey;
      return undefined;
    }
    shownView.current = viewKey;
    const frame = window.requestAnimationFrame(focusHeadingIfLost);
    return (): void => {
      window.cancelAnimationFrame(frame);
    };
  }, [viewKey]);

  useEffect(
    () => (): void => {
      currentUpload.current?.cancel();
    },
    [],
  );

  function rememberOpener(): void {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }

  function focusAfterRefetch(key: string): void {
    pendingFocus.current = {
      key,
      listAt: queryClient.getQueryState(listKey)?.dataUpdatedAt ?? 0,
      foldersAt: queryClient.getQueryState(libraryFoldersKey)?.dataUpdatedAt ?? 0,
    };
    setFocusRequest((count) => count + 1);
  }

  function showNotice(message: Notice['message'], moved: Moved | null = null): void {
    setAlert(null);
    setIssued(null);
    setNotice((previous) => ({ message, moved, count: (previous?.count ?? 0) + 1, view: viewKey }));
  }

  function folderName(id: string | null): string {
    return nodes.find((node) => node.folder.id === id)?.folder.name ?? t('library.rootTarget');
  }

  function showAlert(message: string): void {
    setNotice(null);
    setIssued(null);
    setAlert((previous) => ({ message, count: (previous?.count ?? 0) + 1, view: viewKey }));
  }

  function closeDialog(): void {
    if (dialog?.kind === 'upload') {
      dialog.upload.cancel();
    }
    setDialog(null);
  }

  function itemGone(): void {
    closeDialog();
    void queryClient.invalidateQueries({ queryKey: libraryKey });
    showNotice('gone');
  }

  function savedTo(key: string): void {
    setDialog(null);
    setNotice(null);
    setAlert(null);
    focusAfterRefetch(key);
  }

  function startUpload(file: File): void {
    rememberOpener();
    if (opener.current === null || !opener.current.isConnected || opener.current === document.body) {
      opener.current = menuButton.current;
    }
    const upload = new LibraryUpload(client, session, file);
    currentUpload.current = upload;
    setDialog({ kind: 'upload', upload });
  }

  function acceptFile(file: File): void {
    if (me.state !== 'active') {
      rememberOpener();
      setDialog({ kind: 'uploadPrompt' });
      return;
    }
    startUpload(file);
  }

  function chooseUpload(): void {
    rememberOpener();
    if (me.state !== 'active') {
      setDialog({ kind: 'uploadPrompt' });
      return;
    }
    fileInput.current?.click();
  }

  function applySearch(term: string | null): void {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (term === null) {
          next.delete('q');
        } else {
          next.set('q', term);
        }
        return next;
      },
      { replace: true },
    );
  }

  function createAssignment(): void {
    const idempotencyKey = crypto.randomUUID();
    createAction.run(async (): Promise<ActionState> => {
      const { data, error, response } = await client.POST('/api/v1/library/templates', {
        params: { header: { 'Idempotency-Key': idempotencyKey } },
        body: { title: t('library.newAssignment'), folder_id: folder, blocks: [] },
      });
      if (data === undefined) {
        const refused = refusedBy(response, error);
        if (response.status === 404) {
          itemGone();
        } else {
          showAlert(actionRefusal(t, refused) ?? '');
        }
        return refused;
      }
      void queryClient.invalidateQueries({ queryKey: libraryKey, refetchType: 'none' });
      void navigate(templateAddress(data.id));
      return done;
    });
  }

  function openMaterial(item: LibraryItem): void {
    const attachmentId = item.attachment_id;
    if (attachmentId === undefined) {
      showAlert(t('errors.internal'));
      return;
    }
    setBusyRow(rowKey({ kind: 'item', item }));
    rowAction.run(async (): Promise<ActionState> => {
      const { data, error, response } = await client.GET('/api/v1/attachments/{id}', {
        params: {
          path: { id: attachmentId },
          query: { ref: `material:${item.id}`, disposition: 'attachment' },
        },
      });
      setBusyRow(null);
      if (data === undefined) {
        const refused = refusedBy(response, error);
        if (response.status === 404) {
          itemGone();
        } else {
          showAlert(actionRefusal(t, refused) ?? '');
        }
        return refused;
      }
      const address = downloadAddress(attachmentId, data.url, window.location.origin);
      if (address === null) {
        showAlert(t('errors.internal'));
        return done;
      }
      startDownload(address);
      return done;
    });
  }

  async function sendDuplicate(item: LibraryItem): Promise<DuplicateAnswer> {
    const body = {
      title: cutToCodePoints(t('library.copyTitle', { title: item.title }), titleLimit),
      folder_id: item.folder_id,
    };
    const answer =
      item.kind === 'task'
        ? await client.POST('/api/v1/bank/own/tasks/{id}/duplicate', { params: { path: { id: item.id } }, body })
        : await client.POST('/api/v1/library/templates/{id}/duplicate', { params: { path: { id: item.id } }, body });
    return {
      data: answer.data === undefined ? undefined : { id: answer.data.id },
      error: answer.error,
      response: answer.response,
    };
  }

  function duplicateItem(item: LibraryItem): void {
    const key = rowKey({ kind: 'item', item });
    setBusyRow(key);
    rowAction.run(async (): Promise<ActionState> => {
      const { data, error, response } = await sendDuplicate(item);
      if (data === undefined) {
        setBusyRow(null);
        const refused = refusedBy(response, error);
        if (response.status === 404) {
          itemGone();
        } else if (response.status === 409) {
          showAlert(t('library.copiedFromUnavailable'));
        } else {
          showAlert(actionRefusal(t, refused) ?? '');
        }
        return refused;
      }
      await queryClient.invalidateQueries({ queryKey: libraryKey });
      setBusyRow(null);
      setNotice(null);
      setAlert(null);
      focusAfterRefetch(`${item.kind}:${data.id}`);
      return done;
    });
  }

  function onCommand(command: RowCommand, target: LibraryTarget, control: RowControl): void {
    if (command === 'open' && target.kind === 'item') {
      if (target.item.kind === 'material') {
        openMaterial(target.item);
      } else if (target.item.kind === 'task') {
        void navigate(libraryTaskAddress(target.item.id, target.item.folder_id));
      } else {
        void navigate(templateAddress(target.item.id));
      }
      return;
    }
    if (command === 'duplicate' && target.kind === 'item') {
      duplicateItem(target.item);
      return;
    }
    rememberOpener();
    if (command === 'issue' && target.kind === 'item') {
      setNotice(null);
      setAlert(null);
      setIssued(null);
      openIssue(issueAssignmentAddress(target.item.id), libraryRowOpener(rowKey(target), control));
      return;
    }
    if (command === 'rename') {
      setDialog({ kind: 'name', subject: { kind: 'rename', target } });
    } else if (command === 'move') {
      setDialog({ kind: 'move', target });
    } else if (command === 'delete') {
      setDialog({ kind: 'delete', target });
    }
  }

  const rootEmpty =
    view === 'all' &&
    !searching &&
    folder === null &&
    list.isSuccess &&
    childFolders.length === 0 &&
    items.length === 0 &&
    !list.hasNextPage &&
    (!includeBoards || (boards.isSuccess && boards.data.length === 0));

  if (!texts.ready) {
    return (
      <Page width="fluid">
        {texts.failed ? <LoadFailed error={asApiError(undefined)} onRetry={texts.retry} /> : <DelayedLoading />}
      </Page>
    );
  }

  if (notFound) {
    return (
      <Page width="fluid" title="page.notFound" focusTitle>
        <NotFoundContent />
      </Page>
    );
  }

  return (
    <Page
      width="fluid"
      action={homeworkTexts.ready && !boardsOnly ? <CreateTaskMenu opener="library-create" /> : undefined}
      menu={
        boardsOnly ? undefined : (
          <ActionMenu
            label={t('library.moreActions')}
            busy={createAction.busy}
            unavailable={createAction.busy}
            buttonRef={menuButton}
            items={[
              { label: t('library.upload'), onChoose: chooseUpload },
              {
                label: t('library.newFolder'),
                onChoose: (): void => {
                  rememberOpener();
                  setDialog({ kind: 'name', subject: { kind: 'newFolder', parentId: folder } });
                },
              },
              { label: t('library.blankTemplate'), onChoose: createAssignment },
            ]}
          >
            <MoreIcon />
          </ActionMenu>
        )
      }
    >
      <input
        ref={fileInput}
        type="file"
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.item(0) ?? null;
          event.target.value = '';
          if (file !== null) {
            acceptFile(file);
          }
        }}
      />
      <LibraryTabs current={view} folder={folder} search={search} />
      {issued === null ? null : <IssuedNotice key={issued.count} issueId={issued.issueId} />}
      {notice?.view !== viewKey ? null : notice.moved === null ? (
        <FocusedNotice
          key={notice.count}
          message={notice.message === 'moved' ? t('library.moved') : t('library.gone')}
        />
      ) : (
        <MovedNotice key={notice.count} moved={notice.moved} folderName={folderName} />
      )}
      {alert?.view !== viewKey ? null : <FormAlert key={alert.count}>{alert.message}</FormAlert>}
      <div aria-busy={homeworkTexts.pending} className="flex min-w-0 flex-col gap-4">
        <LibrarySearch urlQuery={search} input={searchInput} onSearch={applySearch} />
        {boardsOnly ? (
          canListBoards ? (
            <WhiteboardLibrary boards={boards} searching={searching} />
          ) : (
            <ConfirmEmailPrompt />
          )
        ) : (
          <>
            <FolderChoice nodes={nodes} current={searching ? null : folder} view={view} />
            {searching || firstPage === undefined ? null : <Breadcrumbs library={firstPage} view={view} />}
            {list.isError && list.data !== undefined ? (
              <RefetchFailed
                error={asApiError(list.error)}
                onRetry={() => {
                  void list.refetch();
                }}
              />
            ) : null}
            <ListBody
              key={viewKey}
              list={list}
              searching={searching}
              view={view}
              folders={childFolders}
              items={items}
              empty={rootEmpty ? <EmptyLibrary onChoose={chooseUpload} onFile={acceptFile} /> : null}
              noRows={
                includeBoards && (boards.isPending || boards.isError || (boards.data?.length ?? 0) > 0) ? null : (
                  <NoRows
                    searching={searching}
                    templatesOnly={view === 'templates'}
                    folderActions={
                      <button type="button" onClick={chooseUpload} className={quietButtonClass}>
                        {t('library.upload')}
                      </button>
                    }
                    onClearSearch={() => {
                      searchInput.current?.focus();
                      applySearch(null);
                    }}
                  />
                )
              }
              handlers={{
                busyRow,
                issuable: me.email_verified && homeworkTexts.ready,
                confirmed: me.email_verified,
                onCommand,
              }}
            />
            {includeBoards ? <WhiteboardLibrary boards={boards} searching embedded /> : null}
          </>
        )}
      </div>
      <NameDialog
        subject={dialog?.kind === 'name' ? dialog.subject : null}
        returnFocus={opener}
        onClose={closeDialog}
        onGone={itemGone}
        onSaved={savedTo}
      />
      <MoveDialog
        target={dialog?.kind === 'move' ? dialog.target : null}
        nodes={nodes}
        returnFocus={opener}
        onClose={closeDialog}
        onGone={itemGone}
        onMoved={(moved) => {
          forgetOwnTask(queryClient, moved.target);
          setDialog(null);
          showNotice('moved', moved);
        }}
      />
      <DeleteDialog
        target={dialog?.kind === 'delete' ? dialog.target : null}
        returnFocus={opener}
        onClose={closeDialog}
        onGone={itemGone}
        onDeleted={() => {
          if (dialog?.kind === 'delete') {
            forgetOwnTask(queryClient, dialog.target);
          }
          setDialog(null);
          setNotice(null);
          setAlert(null);
          void queryClient.invalidateQueries({ queryKey: libraryKey });
        }}
      />
      <UploadDialog
        upload={dialog?.kind === 'upload' ? dialog.upload : null}
        folderId={folder}
        returnFocus={opener}
        onClose={closeDialog}
        onGone={itemGone}
        onSaved={(item) => {
          savedTo(`material:${item.id}`);
        }}
      />
      <UploadPromptDialog open={dialog?.kind === 'uploadPrompt'} returnFocus={opener} onClose={closeDialog} />
    </Page>
  );
}
