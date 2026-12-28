import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Fragment,
  type ReactElement,
  type RefObject,
  Suspense,
  lazy,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useParams } from 'react-router';

import { useScheduler } from '../../app/clock.ts';
import { ModalDialog } from '../../components/ui/Dialog.tsx';
import {
  ActionButton,
  FormAlert,
  FormActions,
  dangerFilledButtonClass,
  fieldClass,
  linkClass,
  primaryButtonClass,
  quietButtonClass,
} from '../../components/ui/Form.tsx';
import { actionClass } from '../../components/ui/Actions.tsx';
import { ChevronRightIcon, PencilIcon, RefreshIcon } from '../../components/ui/icons.tsx';
import { useOpenFormRoute, useReturnFocus } from '../../components/ui/formRoute.ts';
import { CheckIcon, DashIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { LiveNotice } from '../../components/ui/LiveNotice.tsx';
import { DelayedLoading, LoadFailed, focusIsLost } from '../../components/ui/LoadState.tsx';
import { Page } from '../../components/ui/Page.tsx';
import { refusalText } from '../../components/ui/Refusal.tsx';
import { type SaveStateKind, SaveState } from '../../components/ui/SaveState.tsx';
import { StatusPill } from '../../components/ui/StatusPill.tsx';
import { type ApiError, asApiError, useApiClient } from '../../lib/api/client.ts';
import { useSession, useSignedInAccount } from '../../lib/api/session.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { useNavigateAfterEffects } from '../../routes/effectNavigation.ts';
import { NotFoundContent } from '../../routes/NotFoundPage.tsx';
import { parseStudentView, type StudentAssignment } from '../assignment/studentView.ts';
import { assignmentTextLoaders } from '../assignment/texts.ts';
import { type PickedTemplate, noFilters, ownTaskAddress } from '../bank/api.ts';
import type { BankSheetProps, SheetChoice } from '../bank/BankSheet.tsx';
import { type Place, emptyPlace } from '../bank/nodes.ts';
import { type SaveToBankTarget, type SavedToBank, SaveToBankDialog } from '../bank/SaveToBankDialog.tsx';
import { bankTextLoaders } from '../bank/texts.ts';
import { issueAssignmentAddress } from '../homework/api.ts';
import { IssuedNotice, homeworkTextLoaders, useIssuedResult } from '../homework/IssueAssignment.tsx';
import { folderTree, libraryListsKey } from '../library/api.ts';
import { folderAddress } from '../library/LibraryTable.tsx';
import { LibraryUpload } from '../library/upload.ts';
import { fetchStudentView, fetchTemplate, saveTemplate, templateKey } from './api.ts';
import { type AutosaveStatus, type SaveOutcome, type Template, TemplateAutosave } from './autosave.ts';
import { AddBlockChoices } from './AddBlockChoices.tsx';
import { dropPlaceholderClass, useReorderDrag } from '../../components/ui/reorderDrag.ts';
import { BlockCard, type BlockActions } from './BlockCard.tsx';
import { BlockNavigation } from './BlockNavigation.tsx';
import { FolderBack, useLibraryFolders } from './FolderBack.tsx';
import {
  type Block,
  type NewBlockType,
  blockInput,
  cutToCodePoints,
  duplicateBlock,
  isQuestion,
  limits,
  moveBlock,
  newBlock,
  newMaterialBlock,
  parseBlock,
  placeBlock,
  storedCopy,
} from './blocks.ts';
import {
  type DisplayEntries,
  type PictureUpload,
  type ProblemCode,
  displayEntries,
  earliestExpiry,
  noDisplayEntries,
  problemsByBlock,
} from './display.ts';
import { focusId } from './fields.tsx';
import { type ChosenMaterial, MaterialPicker } from './MaterialPicker.tsx';
import { PreviewDialog } from './PreviewDialog.tsx';
import { builderTextLoaders } from './texts.ts';

const builderIssueOpener = 'builder-issue';

type BankSheetComponent = (props: BankSheetProps) => ReactElement;

let bankSheetLoad: Promise<BankSheetComponent> | null = null;

function loadBankSheet(): Promise<BankSheetComponent> {
  const loading = bankSheetLoad ?? import('../bank/BankSheet.tsx').then((module) => module.BankSheet);
  bankSheetLoad = loading;
  void loading.catch(() => {
    if (bankSheetLoad === loading) {
      bankSheetLoad = null;
    }
  });
  return loading;
}

const LazyBankSheet = lazy(async () => ({ default: await loadBankSheet() }));

interface SavedBlock {
  readonly task: SavedToBank;
  readonly blockId: string;
}

function IssueButton({
  busy,
  buttonRef,
  onIssue,
}: {
  readonly busy: boolean;
  readonly buttonRef: RefObject<HTMLButtonElement | null>;
  readonly onIssue: () => void;
}): ReactElement {
  const { t } = useTranslation();
  useReturnFocus(builderIssueOpener, buttonRef);

  return (
    <ActionButton busy={busy} onClick={onIssue} className={primaryButtonClass} ref={buttonRef}>
      {t('homework.issue')}
    </ActionButton>
  );
}

const expiryMarginMilliseconds = 30_000;
const minimumRefetchMilliseconds = 5_000;

type PickerTarget =
  { readonly kind: 'insert'; readonly at: number } | { readonly kind: 'replace'; readonly blockId: string };

interface Summary {
  readonly problems: ReadonlyMap<string | null, readonly ProblemCode[]>;
  readonly count: number;
  readonly ready: boolean;
}

function summaryOf(template: Template): Summary {
  return { problems: problemsByBlock(template), count: template.problems.length, ready: template.ready };
}

function useFocusRequests(): { readonly request: (id: string) => void } {
  const pending = useRef<string | null>(null);
  const [, setRequested] = useState(0);
  useEffect(() => {
    const target = pending.current;
    if (target === null) {
      return;
    }
    const element = document.getElementById(target);
    if (element !== null) {
      pending.current = null;
      element.focus();
      element.scrollIntoView({ block: 'nearest' });
    }
  });
  return {
    request: (id: string): void => {
      pending.current = id;
      setRequested((value) => value + 1);
    },
  };
}

function statusText(t: TFunction, status: AutosaveStatus): string | null {
  switch (status.kind) {
    case 'saving':
      return t('builder.saving');
    case 'saved':
      return t('builder.saved');
    case 'failed':
      return t('builder.notSaved');
    case 'editing':
    case 'blankTitle':
    case 'conflict':
      return null;
  }
}

function failureText(t: TFunction, status: AutosaveStatus): string | null {
  if (status.kind !== 'failed') {
    return null;
  }
  switch (status.reason) {
    case 'tooLarge':
      return t('builder.tooLarge');
    case 'storageLimit':
      return t('builder.storageLimit');
    default:
      return errorText(t, status.error);
  }
}

function saveStateKind(status: AutosaveStatus): SaveStateKind | null {
  switch (status.kind) {
    case 'saving':
    case 'saved':
    case 'failed':
      return status.kind;
    case 'editing':
    case 'blankTitle':
    case 'conflict':
      return null;
  }
}

interface HeaderSlots {
  readonly status: HTMLElement | null;
  readonly actions: HTMLElement | null;
}

function ReadinessPill({
  ready,
  showProblems,
  count,
}: {
  readonly ready: boolean;
  readonly showProblems: boolean;
  readonly count: number;
}): ReactElement {
  const { t } = useTranslation();
  if (ready) {
    return (
      <StatusPill
        tone="success"
        icon={<CheckIcon />}
        label={t('builder.readyPill')}
        description={t('builder.readyToIssue')}
      />
    );
  }
  if (showProblems) {
    return <StatusPill tone="warning" icon={<WarningIcon />} label={t('builder.problems', { count })} />;
  }
  return (
    <StatusPill tone="muted" icon={<DashIcon />} label={t('builder.draftPill')} description={t('builder.draft')} />
  );
}

function errorText(t: TFunction, error: ApiError): string {
  return refusalText(t, error, null, undefined);
}

function Breadcrumbs({ folderId }: { readonly folderId: string | null }): ReactElement {
  const { t } = useTranslation();
  const folders = useLibraryFolders(true);
  const node = folderTree(folders.data ?? []).find((entry) => entry.folder.id === folderId);
  return (
    <nav aria-label={t('builder.path')}>
      <ol className="flex flex-wrap items-center gap-1 text-small text-text-muted">
        <li>
          <Link to={folderAddress(null)} className={linkClass}>
            {t('builder.root')}
          </Link>
        </li>
        {(node?.path ?? []).map((folder) => (
          <li key={folder.id} className="flex items-center gap-1">
            <span aria-hidden="true">/</span>
            <Link to={folderAddress(folder.id)} dir="auto" className={`${linkClass} break-words`}>
              <bdi dir="auto">{folder.name}</bdi>
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function ConflictNotice({ onReload }: { readonly onReload: () => Promise<boolean> }): ReactElement {
  const { t } = useTranslation();
  const notice = useRef<HTMLParagraphElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(0);
  useEffect(() => {
    notice.current?.focus();
  }, []);
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-warning p-4">
      <div className="flex flex-wrap items-center gap-3">
        <p ref={notice} role="status" tabIndex={-1} className="text-strong outline-none">
          {t('builder.conflict')}
        </p>
        <ActionButton
          busy={busy}
          onClick={() => {
            setBusy(true);
            void onReload().then((reloaded) => {
              setBusy(false);
              if (!reloaded) {
                setFailed((count) => count + 1);
              }
            });
          }}
          className={primaryButtonClass}
        >
          {t('builder.reload')}
        </ActionButton>
      </div>
      {failed === 0 ? null : <FormAlert key={failed}>{t('errors.internal')}</FormAlert>}
    </div>
  );
}

function blockPrompt(block: Block): string {
  if (isQuestion(block)) {
    return block.prompt;
  }
  return block.type === 'instruction' ? block.text : '';
}

function Editor({
  initial,
  latest,
  focusTitle,
  onReload,
  onTitle,
  header,
  revealed,
  onReveal,
  focusBlock,
  bankChoice,
  onBankChoice,
  onBankAdded,
}: {
  readonly initial: Template;
  readonly latest: Template;
  readonly focusTitle: boolean;
  readonly focusBlock: string | null;
  readonly onReload: () => Promise<boolean>;
  readonly onTitle: (title: string) => void;
  readonly header: HeaderSlots;
  readonly revealed: boolean;
  readonly onReveal: () => void;
  readonly bankChoice: SheetChoice;
  readonly onBankChoice: (choice: SheetChoice) => void;
  readonly onBankAdded: (template: PickedTemplate, count: number, firstBlockId: string | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const session = useSession();
  const me = useSignedInAccount();
  const scheduler = useScheduler();
  const queryClient = useQueryClient();
  const prefix = useId();
  const titleId = `${prefix}-title`;
  const titleHintId = `${prefix}-title-hint`;
  const renameHeadingId = `${prefix}-rename-title`;
  const renameButton = useRef<HTMLButtonElement>(null);
  const renameInput = useRef<HTMLInputElement>(null);
  const [renameDraft, setRenameDraft] = useState<string | null>(null);
  const [renameInvalid, setRenameInvalid] = useState(false);
  function openRename(): void {
    setRenameInvalid(false);
    setRenameDraft(titleValue.current);
  }
  const { request: focus } = useFocusRequests();
  const [title, setTitle] = useState(initial.title);
  useEffect(() => {
    onTitle(title);
  }, [title, onTitle]);
  const [insertSlot, setInsertSlot] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<readonly Block[]>(() => initial.blocks.map(parseBlock));
  const [picked, setPicked] = useState<DisplayEntries>(noDisplayEntries);
  const display = useMemo(() => displayEntries(latest, picked), [latest, picked]);
  const summary = useMemo(() => summaryOf(latest), [latest]);
  const [uploads, setUploads] = useState<readonly PictureUpload[]>([]);
  const [picker, setPicker] = useState<PickerTarget | null>(null);
  const [preview, setPreview] = useState<StudentAssignment | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewAlert, setPreviewAlert] = useState<string | null>(null);
  const [saveTarget, setSaveTarget] = useState<SaveToBankTarget | null>(null);
  const [savedToBank, setSavedToBank] = useState<SavedBlock | null>(null);
  const [lastPlace, setLastPlace] = useState<Place>(emptyPlace);
  const bankEntry = useRef<HTMLButtonElement>(null);
  const [bankLoaded, setBankLoaded] = useState(false);
  const [bankOpen, setBankOpen] = useState(false);
  const bankRequest = useRef(0);
  const [bankOpening, setBankOpening] = useState(false);
  const [bankReady, setBankReady] = useState(false);
  const [bankVersion, setBankVersion] = useState(initial.version);
  const [bankFailed, setBankFailed] = useState(0);
  const saveOpener = useRef<HTMLElement | null>(null);
  const pickerOpener = useRef<HTMLElement | null>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const issueButton = useRef<HTMLButtonElement>(null);
  const homeworkTexts = useFeatureTexts('homework', homeworkTextLoaders);
  const bankTexts = useFeatureTexts('bank', bankTextLoaders);
  const [issueBusy, setIssueBusy] = useState(false);
  const openIssueRoute = useOpenFormRoute(me.id);
  const issuedId = useIssuedResult();
  const [issued, setIssued] = useState<{ readonly issueId: string; readonly count: number } | null>(() =>
    issuedId === null ? null : { issueId: issuedId, count: 1 },
  );
  const root = useRef<HTMLDivElement>(null);
  const navigation = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  const layoutWide = useRef(false);
  const switchFocus = useRef<boolean>(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const deleteOpener = useRef<HTMLElement | null>(null);
  const deleteCancel = useRef<HTMLButtonElement>(null);
  const deleteHeadingId = `${prefix}-delete-heading`;
  const deleteTextId = `${prefix}-delete-text`;
  const {
    listRef,
    placeholderRef,
    startDrag: startItemDrag,
  } = useReorderDrag({
    enabled: true,
    itemKeys: blocks.map((block) => block.id),
    onMove: reorderBlocks,
  });
  const failedAddresses = useRef(new Set<string>());
  const titleValue = useRef(title);
  const blocksValue = useRef(blocks);
  const arrivalFocused = useRef(false);
  useEffect(() => {
    if (arrivalFocused.current || focusBlock === null) {
      return;
    }
    arrivalFocused.current = true;
    if (blocksValue.current.some((block) => block.id === focusBlock)) {
      focus(focusId(prefix, focusBlock, 'heading'));
    }
  });
  const [autosave] = useState(
    () =>
      new TemplateAutosave({
        scheduler,
        version: initial.version,
        storedBlockIds: initial.blocks.map((block) => block.id),
        newSaveId: (): string => crypto.randomUUID(),
        send: (request): Promise<SaveOutcome> => saveTemplate(client, initial.id, request),
        onSaved: (template): void => {
          queryClient.setQueryData(templateKey(initial.id), template);
          void queryClient.invalidateQueries({ queryKey: libraryListsKey });
        },
      }),
  );
  const status = useSyncExternalStore(autosave.subscribe, autosave.snapshot);

  useLayoutEffect(() => {
    const element = root.current;
    if (element === null) {
      return undefined;
    }
    function measure(): void {
      if (element === null) {
        return;
      }
      const next = element.getBoundingClientRect().width >= 960;
      if (next === layoutWide.current) {
        return;
      }
      const focused = document.activeElement;
      switchFocus.current = focused !== null && navigation.current?.contains(focused) === true;
      layoutWide.current = next;
      setWide(next);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return (): void => {
      observer.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    const headingTarget = switchFocus.current;
    switchFocus.current = false;
    if (headingTarget) {
      root.current?.closest('article')?.querySelector('h1')?.focus();
    }
  }, [wide]);

  useEffect(
    () => (): void => {
      autosave.leave();
    },
    [autosave],
  );

  const uploadsValue = useRef(uploads);
  useEffect(() => {
    uploadsValue.current = uploads;
  }, [uploads]);
  useEffect(
    () => (): void => {
      for (const entry of uploadsValue.current) {
        entry.upload.cancel();
      }
    },
    [],
  );

  useEffect(() => {
    if (focusTitle) {
      renameButton.current?.focus();
    }
  }, [focusTitle]);

  useEffect(() => {
    const expiry = earliestExpiry(display);
    if (expiry === null) {
      return undefined;
    }
    const wait = Math.max(minimumRefetchMilliseconds, expiry - expiryMarginMilliseconds - scheduler.wallClock());
    return scheduler.schedule(wait, () => {
      void queryClient.invalidateQueries({ queryKey: templateKey(initial.id) });
    });
  }, [display, scheduler, queryClient, initial.id]);

  function dropUploads(matches: (entry: PictureUpload) => boolean): void {
    for (const entry of uploadsValue.current.filter(matches)) {
      entry.upload.cancel();
    }
    setUploads((entries) => entries.filter((entry) => !matches(entry)));
  }

  function addressFailed(url: string): void {
    if (failedAddresses.current.has(url)) {
      return;
    }
    failedAddresses.current.add(url);
    void queryClient.invalidateQueries({ queryKey: templateKey(initial.id) });
  }

  function commit(nextTitle: string, nextBlocks: readonly Block[]): void {
    titleValue.current = nextTitle;
    blocksValue.current = nextBlocks;
    setTitle(nextTitle);
    setBlocks(nextBlocks);
    autosave.changed({ title: nextTitle, blocks: nextBlocks.map(blockInput) });
  }

  function changeBlocks(change: (current: readonly Block[]) => readonly Block[]): void {
    commit(titleValue.current, change(blocksValue.current));
  }

  function reorderBlocks(from: number, to: number): void {
    changeBlocks((current) => placeBlock(current, from, to));
  }

  function insertAt(index: number, block: Block): void {
    changeBlocks((current) => [...current.slice(0, index), block, ...current.slice(index)]);
    focus(focusId(prefix, block.id, 'first'));
  }

  function addBlock(
    type: NewBlockType | 'material',
    opener: HTMLElement | null,
    at = blocksValue.current.length,
  ): void {
    if (type === 'material') {
      pickerOpener.current = opener;
      setPicker({ kind: 'insert', at });
      return;
    }
    insertAt(
      at,
      newBlock(type, () => crypto.randomUUID()),
    );
  }

  function chooseMaterial(material: ChosenMaterial): void {
    const target = picker;
    setPicker(null);
    if (target === null) {
      return;
    }
    setPicked((previous) => ({
      ...previous,
      materials: new Map(previous.materials).set(material.materialId, {
        attachmentId: material.attachmentId,
        title: material.title,
        filename: material.filename,
        deleted: false,
        url: null,
        expiresAt: null,
      }),
    }));
    if (target.kind === 'insert') {
      insertAt(
        target.at,
        newMaterialBlock(material.materialId, () => crypto.randomUUID()),
      );
      return;
    }
    changeBlocks((current) =>
      current.map((block) =>
        block.id === target.blockId && block.type === 'material'
          ? { ...block, materialId: material.materialId }
          : block,
      ),
    );
  }

  function closePicker(): void {
    const target = picker;
    setPicker(null);
    if (target?.kind === 'insert') {
      if (pickerOpener.current?.isConnected === true) {
        pickerOpener.current.focus();
      } else {
        focus(`${prefix}-add-block`);
      }
    }
  }

  function addPicture(blockId: string, file: File): void {
    const upload = new LibraryUpload(client, session, file, 'prompt_image');
    const entry: PictureUpload = { key: crypto.randomUUID(), blockId, upload };
    setUploads((current) => [...current, entry]);
    const unsubscribe = upload.subscribe(() => {
      const state = upload.snapshot();
      if (state.kind !== 'uploaded') {
        return;
      }
      unsubscribe();
      setUploads((current) => current.filter((candidate) => candidate.key !== entry.key));
      setPicked((previous) => ({
        ...previous,
        images: new Map(previous.images).set(state.file.id, {
          filename: state.file.filename,
          width: null,
          height: null,
          url: null,
          expiresAt: null,
        }),
      }));
      changeBlocks((current) =>
        current.map((block) =>
          block.id === blockId && isQuestion(block) && block.imageIds.length < limits.images
            ? { ...block, imageIds: [...block.imageIds, state.file.id] }
            : block,
        ),
      );
    });
  }

  function blockActions(block: Block, index: number): BlockActions {
    return {
      change: (next): void => {
        changeBlocks((current) => current.map((entry) => (entry.id === block.id ? next : entry)));
      },
      move: (offset, button): void => {
        changeBlocks((current) =>
          moveBlock(
            current,
            current.findIndex((entry) => entry.id === block.id),
            offset,
          ),
        );
        focus(focusId(prefix, block.id, button));
      },
      duplicate: (): void => {
        const copy = duplicateBlock(autosave.holds(block.id) ? storedCopy(block) : block, () => crypto.randomUUID());
        changeBlocks((current) => {
          const position = current.findIndex((entry) => entry.id === block.id);
          return [...current.slice(0, position + 1), copy, ...current.slice(position + 1)];
        });
        focus(focusId(prefix, copy.id, 'first'));
      },
      ...(me.email_verified
        ? {
            saveToBank: (): void => {
              void openSaveToBank(block, index);
            },
          }
        : {}),
      remove: (): void => {
        deleteOpener.current = document.getElementById(focusId(prefix, block.id, 'actions'));
        setDeleteId(block.id);
      },
      chooseMaterial: (opener): void => {
        pickerOpener.current = opener;
        setPicker({ kind: 'replace', blockId: block.id });
      },
      addPicture: (file): void => {
        addPicture(block.id, file);
      },
      removePicture: (attachmentId): void => {
        changeBlocks((current) =>
          current.map((entry) =>
            entry.id === block.id && isQuestion(entry)
              ? { ...entry, imageIds: entry.imageIds.filter((id) => id !== attachmentId) }
              : entry,
          ),
        );
      },
      dismissUpload: (key): void => {
        dropUploads((entry) => entry.key === key);
        focus(focusId(prefix, block.id, 'add-picture'));
      },
      focus,
      startDrag: (event): void => {
        startItemDrag(event, index);
      },
    };
  }

  async function openSaveToBank(block: Block, index: number): Promise<void> {
    saveOpener.current = document.getElementById(focusId(prefix, block.id, 'actions'));
    setSavedToBank(null);
    const clean = await autosave.flush();
    if (clean) {
      const saved = queryClient.getQueryData<Template>(templateKey(initial.id));
      const source = saved?.blocks.find((entry) => entry.id === block.id);
      setSaveTarget({
        templateId: initial.id,
        blockId: block.id,
        position: index + 1,
        prompt: blockPrompt(block),
        sourceTopicId: source?.source_topic_id ?? null,
      });
    } else if (autosave.snapshot().kind === 'blankTitle') {
      openRename();
    }
  }

  function changeInsertion(slot: string | null): void {
    if (slot !== 'end') {
      bankRequest.current += 1;
      setBankOpening(false);
      setBankOpen(false);
    }
    setInsertSlot(slot);
  }

  async function openBankSheet(): Promise<void> {
    const request = ++bankRequest.current;
    setBankOpening(true);
    try {
      const [clean] = await Promise.all([autosave.flush(), loadBankSheet()]);
      if (request !== bankRequest.current) return;
      setBankLoaded(true);
      if (clean) {
        setBankVersion(autosave.savedVersion);
        setBankOpen(true);
      } else if (autosave.snapshot().kind === 'blankTitle') {
        openRename();
      }
    } catch (error: unknown) {
      console.error('bank_sheet_load_failed', error instanceof Error ? error.name : typeof error);
      if (request === bankRequest.current) setBankFailed((count) => count + 1);
    } finally {
      if (request === bankRequest.current) setBankOpening(false);
    }
  }

  async function openPreview(): Promise<void> {
    setPreviewAlert(null);
    setPreviewBusy(true);
    try {
      const clean = await autosave.flush();
      if (!clean) {
        return;
      }
      setPreview(parseStudentView(await fetchStudentView(client, initial.id)));
    } catch (error: unknown) {
      setPreviewAlert(errorText(t, asApiError(error)));
    } finally {
      setPreviewBusy(false);
    }
  }

  async function openIssue(): Promise<void> {
    issueButton.current?.focus();
    setIssued(null);
    setIssueBusy(true);
    try {
      const clean = await autosave.flush();
      const saved = queryClient.getQueryData<Template>(templateKey(initial.id));
      if (clean && saved?.ready === true) {
        openIssueRoute(issueAssignmentAddress(saved.id), builderIssueOpener);
      } else if (clean && saved !== undefined) {
        onReveal();
        const firstProblem = blocksValue.current.find((block) =>
          saved.problems.some((problem) => problem.block_id === block.id),
        );
        focus(
          saved.problems.some((problem) => problem.code === 'no_blocks') || firstProblem === undefined
            ? `${prefix}-add-block`
            : focusId(prefix, firstProblem.id, 'heading'),
        );
      } else if (autosave.snapshot().kind === 'blankTitle') {
        openRename();
      }
    } finally {
      setIssueBusy(false);
    }
  }

  const issueShown = homeworkTexts.ready && me.email_verified;
  const showProblems = revealed || !me.email_verified;
  const shownStatus = statusText(t, status);
  const failure = failureText(t, status);
  const templateProblems = showProblems ? (summary.problems.get(null) ?? []) : [];
  const deleteIndex = blocks.findIndex((block) => block.id === deleteId);
  const deleteBlock = blocks[deleteIndex];

  function removeBlock(): void {
    const current = blocksValue.current;
    const position = current.findIndex((block) => block.id === deleteId);
    setDeleteId(null);
    if (position === -1) {
      return;
    }
    const neighbour = current[position + 1] ?? current[position - 1];
    changeBlocks((entries) => entries.filter((entry) => entry.id !== deleteId));
    dropUploads((entry) => entry.blockId === deleteId);
    focus(neighbour === undefined ? `${prefix}-add-block` : focusId(prefix, neighbour.id, 'heading'));
  }

  return (
    <div ref={root} data-block-editor="" className="flex min-w-0 flex-col gap-6">
      <ModalDialog
        open={renameDraft !== null}
        busy={false}
        labelledBy={renameHeadingId}
        returnFocus={renameButton}
        initialFocus={renameInput}
        onClose={() => {
          setRenameDraft(null);
        }}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (renameDraft === null) return;
            const next = renameDraft.trim();
            if (next === '') {
              setRenameInvalid(true);
              renameInput.current?.focus();
              return;
            }
            if (next !== titleValue.current) commit(next, blocksValue.current);
            setRenameDraft(null);
          }}
        >
          <h2 id={renameHeadingId} className="text-heading">
            {t('builder.renameTitle')}
          </h2>
          <div className="flex flex-col gap-1">
            <label htmlFor={titleId} className="text-label">
              {t('builder.title')}
            </label>
            <input
              ref={renameInput}
              onFocus={(event) => {
                event.currentTarget.select();
              }}
              id={titleId}
              type="text"
              value={renameDraft ?? ''}
              dir="auto"
              aria-invalid={renameInvalid}
              aria-describedby={renameInvalid ? titleHintId : undefined}
              onChange={(event) => {
                setRenameDraft(cutToCodePoints(event.target.value, limits.title));
                setRenameInvalid(false);
              }}
              className={fieldClass}
            />
            {renameInvalid && (
              <p id={titleHintId} role="alert" className="text-small text-danger">
                {t('builder.blankTitle')}
              </p>
            )}
          </div>
          <FormActions>
            <button
              type="button"
              className={quietButtonClass}
              onClick={() => {
                setRenameDraft(null);
              }}
            >
              {t('builder.cancel')}
            </button>
            <button type="submit" className={primaryButtonClass}>
              {t('builder.saveTitle')}
            </button>
          </FormActions>
        </form>
      </ModalDialog>
      <div className="flex flex-col gap-3 empty:hidden">
        {header.status === null
          ? null
          : createPortal(
              <>
                <button
                  type="button"
                  ref={renameButton}
                  onClick={openRename}
                  aria-label={t('builder.renameTitle')}
                  title={t('builder.renameTitle')}
                  className="inline-grid size-11 shrink-0 place-items-center rounded-full text-icon hover:bg-hover hover:text-text"
                >
                  <PencilIcon size={19} />
                </button>
                <SaveState
                  kind={saveStateKind(status)}
                  text={shownStatus}
                  retry={
                    <ActionButton
                      busy={false}
                      onClick={() => {
                        autosave.retry();
                      }}
                      className={actionClass}
                    >
                      <RefreshIcon />
                      {t('builder.retry')}
                    </ActionButton>
                  }
                />
                <ReadinessPill ready={summary.ready} showProblems={showProblems} count={summary.count} />
              </>,
              header.status,
            )}
        {header.actions === null
          ? null
          : createPortal(
              <div aria-busy={homeworkTexts.pending} className="flex flex-wrap items-center gap-2">
                <ActionButton
                  busy={previewBusy}
                  onClick={() => {
                    void openPreview();
                  }}
                  className={quietButtonClass}
                  ref={previewButton}
                >
                  {t('builder.preview')}
                </ActionButton>
                {issueShown ? (
                  <IssueButton
                    busy={issueBusy}
                    buttonRef={issueButton}
                    onIssue={() => {
                      void openIssue();
                    }}
                  />
                ) : null}
              </div>,
              header.actions,
            )}
        {issued === null ? null : <IssuedNotice key={issued.count} issueId={issued.issueId} />}
        {failure === null ? null : <FormAlert key={`${status.kind}:${failure}`}>{failure}</FormAlert>}
        {previewAlert === null ? null : <FormAlert>{previewAlert}</FormAlert>}
        {status.kind === 'conflict' ? <ConflictNotice onReload={onReload} /> : null}
      </div>
      <div className={wide ? 'grid grid-cols-[minmax(0,1fr)_200px] items-start gap-6' : 'flex min-w-0 flex-col gap-6'}>
        <div className="flex min-w-0 flex-col gap-4">
          <section aria-label={t('builder.blocks')} className="flex min-w-0 flex-col gap-2">
            {templateProblems.length === 0 ? null : (
              <p className="text-small text-warning">
                {templateProblems.map((code) => t(`builder.problemCodes.${code}`)).join(' ')}
              </p>
            )}
            <div className="relative">
              <div ref={listRef} aria-busy={bankTexts.pending} className="flex flex-col">
                {blocks.map((block, index) => (
                  <Fragment key={block.id}>
                    <BlockCard
                      block={block}
                      context={{
                        prefix,
                        origin: window.location.origin,
                        index,
                        count: blocks.length,
                        problems: showProblems ? (summary.problems.get(block.id) ?? []) : [],
                        materials: display.materials,
                        images: display.images,
                        resources: display.resources,
                        uploads: uploads.filter((entry) => entry.blockId === block.id),
                        canAddPictures: me.email_verified,
                        full: blocks.length >= limits.blocks,
                        addressFailed,
                      }}
                      actions={blockActions(block, index)}
                      notice={
                        savedToBank?.blockId === block.id ? (
                          <>
                            <span className="min-w-0 break-words">
                              {t('bank.save.saved', { title: savedToBank.task.title })}
                            </span>
                            <Link to={ownTaskAddress(savedToBank.task.id)} className={actionClass}>
                              <ChevronRightIcon />
                              {t('bank.save.open')}
                            </Link>
                          </>
                        ) : null
                      }
                      problem={
                        saveTarget?.blockId === block.id && bankTexts.failed ? (
                          <LoadFailed
                            error={asApiError(undefined)}
                            onRetry={bankTexts.retry}
                            focusIfLost={() => {
                              if (focusIsLost()) {
                                focus(focusId(prefix, block.id, 'actions'));
                              }
                            }}
                          />
                        ) : null
                      }
                    />
                    {index < blocks.length - 1 ? (
                      <AddBlockChoices
                        controlId={`${prefix}-insert-${block.id}`}
                        after={index + 1}
                        expanded={insertSlot === block.id}
                        onExpand={(open) => {
                          changeInsertion(open ? block.id : null);
                        }}
                        unavailable={blocks.length >= limits.blocks}
                        onChoose={(type, opener) => {
                          addBlock(type, opener, index + 1);
                        }}
                      />
                    ) : null}
                  </Fragment>
                ))}
              </div>
              <div ref={placeholderRef} hidden data-drop-placeholder="" className={dropPlaceholderClass} />
            </div>
          </section>
          <AddBlockChoices
            controlId={`${prefix}-add-block`}
            unavailable={blocks.length >= limits.blocks}
            bankButton={bankEntry}
            bank={
              me.email_verified
                ? {
                    waitReason: uploads.length > 0 ? t('builder.waitForPictures') : null,
                    busy: bankOpening || (bankOpen && !bankReady && !bankTexts.failed),
                    onOpen: (): void => {
                      void openBankSheet();
                    },
                  }
                : undefined
            }
            expanded={insertSlot === 'end'}
            onExpand={(open) => {
              changeInsertion(open ? 'end' : null);
            }}
            onChoose={addBlock}
          />
          {bankFailed === 0 ? null : <FormAlert key={bankFailed}>{t('errors.internal')}</FormAlert>}
          {bankOpen && bankTexts.failed ? (
            <LoadFailed
              error={asApiError(undefined)}
              onRetry={bankTexts.retry}
              focusIfLost={() => {
                if (focusIsLost()) {
                  bankEntry.current?.focus();
                }
              }}
            />
          ) : null}
        </div>
        <div ref={navigation} className={wide ? 'min-w-0' : 'hidden'}>
          {wide ? <BlockNavigation blocks={blocks} prefix={prefix} onMove={reorderBlocks} /> : null}
        </div>
      </div>
      <SaveToBankDialog
        target={saveTarget}
        textsReady={bankTexts.ready}
        lastPlace={lastPlace}
        returnFocus={saveOpener}
        onClose={() => {
          setSaveTarget(null);
        }}
        onSaved={(saved, place) => {
          setSavedToBank(saveTarget === null ? null : { task: saved, blockId: saveTarget.blockId });
          setSaveTarget(null);
          setLastPlace(place);
        }}
      />
      <ModalDialog
        open={deleteBlock !== undefined}
        busy={false}
        labelledBy={deleteHeadingId}
        describedBy={deleteTextId}
        returnFocus={deleteOpener}
        initialFocus={deleteCancel}
        onClose={() => {
          setDeleteId(null);
        }}
      >
        {deleteBlock === undefined ? null : (
          <div className="flex flex-col gap-4">
            <h2 id={deleteHeadingId} className="font-serif text-title">
              {t('builder.deleteTitle', { position: deleteIndex + 1, type: t(`builder.types.${deleteBlock.type}`) })}
            </h2>
            <p id={deleteTextId}>{t('builder.deleteBody')}</p>
            <FormActions>
              <ActionButton busy={false} onClick={removeBlock} className={dangerFilledButtonClass}>
                {t('builder.confirmDelete')}
              </ActionButton>
              <ActionButton
                ref={deleteCancel}
                busy={false}
                onClick={() => {
                  setDeleteId(null);
                }}
                className={quietButtonClass}
              >
                {t('builder.cancel')}
              </ActionButton>
            </FormActions>
          </div>
        )}
      </ModalDialog>
      <MaterialPicker
        open={picker !== null}
        returnFocus={pickerOpener}
        onChoose={chooseMaterial}
        onClose={closePicker}
      />
      {bankLoaded ? (
        <Suspense fallback={null}>
          <LazyBankSheet
            open={bankOpen}
            templateId={initial.id}
            version={bankVersion}
            blockCount={blocks.length}
            choice={bankChoice}
            returnFocus={bankEntry}
            onChoice={onBankChoice}
            onClose={() => {
              setBankOpen(false);
            }}
            onAdded={(template, count) => {
              onBankAdded(template, count, template.blocks[blocksValue.current.length]?.id ?? null);
            }}
            onReload={onReload}
            onReady={setBankReady}
          />
        </Suspense>
      ) : null}
      <PreviewDialog
        assignment={preview}
        returnFocus={previewButton}
        onClose={() => {
          setPreview(null);
        }}
      />
    </div>
  );
}

interface Reloaded {
  readonly epoch: number;
  readonly template: Template;
  readonly added: { readonly count: number; readonly firstBlockId: string | null } | null;
}

interface BuilderArrival {
  readonly variantTasks: number | null;
  readonly focusBlock: string | null;
}

function builderArrival(state: unknown): BuilderArrival {
  if (typeof state !== 'object' || state === null || Array.isArray(state)) {
    return { variantTasks: null, focusBlock: null };
  }
  const tasks = 'variantTasks' in state && typeof state.variantTasks === 'number' ? state.variantTasks : null;
  const block = 'focusBlock' in state && typeof state.focusBlock === 'string' ? state.focusBlock : null;
  return {
    variantTasks: tasks !== null && Number.isSafeInteger(tasks) && tasks >= 0 ? tasks : null,
    focusBlock: block,
  };
}

function BuilderContent({ templateId }: { readonly templateId: string }): ReactElement {
  const { t } = useTranslation();
  const location = useLocation();
  const [revealed, setRevealed] = useState(() => {
    const state: unknown = location.state;
    return (
      typeof state === 'object' &&
      state !== null &&
      !Array.isArray(state) &&
      'revealProblems' in state &&
      state.revealProblems === true
    );
  });
  const [arrival] = useState(() => builderArrival(location.state));
  const scheduleNavigation = useNavigateAfterEffects();
  useEffect(() => {
    if (arrival.variantTasks === null && arrival.focusBlock === null) {
      return undefined;
    }
    return scheduleNavigation(
      { pathname: location.pathname, search: location.search, hash: location.hash },
      { replace: true, state: null },
    );
  }, [arrival, scheduleNavigation, location.pathname, location.search, location.hash]);
  const [headingTitle, setHeadingTitle] = useState<string | null>(null);
  const [statusSlot, setStatusSlot] = useState<HTMLElement | null>(null);
  const [actionSlot, setActionSlot] = useState<HTMLElement | null>(null);
  const client = useApiClient();
  const builderTexts = useFeatureTexts('builder', builderTextLoaders);
  const assignmentTexts = useFeatureTexts('assignment', assignmentTextLoaders);
  const queryClient = useQueryClient();
  const [reloaded, setReloaded] = useState<Reloaded | null>(null);
  const [bankChoice, setBankChoice] = useState<SheetChoice>({ bank: 'shared', filters: noFilters });
  const template = useQuery({
    queryKey: templateKey(templateId),
    queryFn: ({ signal }) => fetchTemplate(client, templateId, signal),
    retry: false,
  });

  const loaded: Reloaded | null =
    reloaded ?? (template.data === undefined ? null : { epoch: 0, template: template.data, added: null });

  const textsFailed = builderTexts.failed || assignmentTexts.failed;
  const missing = template.isError && asApiError(template.error).status === 404;
  const editorShown =
    builderTexts.ready && assignmentTexts.ready && loaded !== null && template.data !== undefined && !missing;

  return (
    <Page
      documentTitle={missing ? t('page.notFound') : t('page.builder')}
      focusTitle={missing || arrival.variantTasks !== null}
      headingText={
        missing
          ? t('page.notFound')
          : loaded === null || !builderTexts.ready || !assignmentTexts.ready
            ? t('page.builder')
            : (headingTitle ?? loaded.template.title).trim() === ''
              ? t('builder.untitled')
              : (headingTitle ?? loaded.template.title)
      }
      headingDir="auto"
      actionsBelowTitleOnPhones
      status={<div ref={setStatusSlot} className="flex flex-wrap items-center gap-2" />}
      action={editorShown ? <div ref={setActionSlot} className="contents" /> : undefined}
      {...(builderTexts.ready
        ? {
            back: <FolderBack folderId={loaded?.template.folder_id ?? null} />,
          }
        : {})}
    >
      {missing ? <NotFoundContent /> : null}
      <LiveNotice
        key={`notice-${String(loaded?.epoch ?? 0)}`}
        message={
          missing || !builderTexts.ready
            ? null
            : loaded !== null && loaded.added !== null
              ? t('builder.bankAdded', { count: loaded.added.count })
              : arrival.variantTasks === null || (loaded?.epoch ?? 0) > 0
                ? null
                : t('builder.variantCreated', { count: arrival.variantTasks })
        }
      />
      {loaded === null || missing || !builderTexts.ready ? null : <Breadcrumbs folderId={loaded.template.folder_id} />}
      {textsFailed ? (
        <LoadFailed
          error={asApiError(undefined)}
          onRetry={() => {
            builderTexts.retry();
            assignmentTexts.retry();
          }}
        />
      ) : null}
      {template.isError && !missing && template.data === undefined ? (
        <LoadFailed
          error={asApiError(template.error)}
          onRetry={() => {
            void template.refetch();
          }}
        />
      ) : null}
      {!builderTexts.ready || !assignmentTexts.ready || loaded === null || template.data === undefined || missing ? (
        textsFailed || template.isError ? null : (
          <DelayedLoading />
        )
      ) : (
        <Editor
          key={loaded.epoch}
          initial={loaded.template}
          latest={template.data}
          focusTitle={loaded.epoch > 0 && loaded.added === null}
          focusBlock={loaded.epoch > 0 ? (loaded.added?.firstBlockId ?? null) : arrival.focusBlock}
          bankChoice={bankChoice}
          onBankChoice={setBankChoice}
          onBankAdded={(added, count, firstBlockId) => {
            queryClient.setQueryData(templateKey(templateId), added);
            void queryClient.invalidateQueries({ queryKey: libraryListsKey });
            setReloaded({ epoch: loaded.epoch + 1, template: added, added: { count, firstBlockId } });
          }}
          onTitle={setHeadingTitle}
          header={{ status: statusSlot, actions: actionSlot }}
          revealed={revealed}
          onReveal={() => {
            setRevealed(true);
          }}
          onReload={async (): Promise<boolean> => {
            const result = await template.refetch();
            if (result.isError || result.data === undefined) {
              return false;
            }
            setReloaded({ epoch: loaded.epoch + 1, template: result.data, added: null });
            return true;
          }}
        />
      )}
    </Page>
  );
}

export function BuilderPage(): ReactElement {
  const { templateId } = useParams();
  const me = useSignedInAccount();
  if (templateId === undefined) {
    throw new Error('The builder route rendered without a template identifier');
  }
  return <BuilderContent key={`${me.id}:${templateId}`} templateId={templateId} />;
}
