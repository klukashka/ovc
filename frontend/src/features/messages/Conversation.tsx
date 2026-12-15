import { type QueryObserverResult, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';

import { useScheduler } from '../../app/clock.ts';
import { ModalDialog } from '../../components/ui/Dialog.tsx';
import {
  ActionButton,
  FormActions,
  FormAlert,
  dangerFilledButtonClass,
  errorMessage,
  primaryButtonClass,
  quietButtonClass,
} from '../../components/ui/Form.tsx';
import { useChatWrite } from '../../components/ui/chatWrite.ts';
import { useFocusAfterRemovedRow } from '../../components/ui/liveRows.ts';
import { FocusedNotice, LiveNotice } from '../../components/ui/LiveNotice.tsx';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { asApiError, useApiClient, type ApiError } from '../../lib/api/client.ts';
import { copyText, type CopyResult } from '../../lib/clipboard.ts';
import { useSession, useSignedInAccount } from '../../lib/api/session.ts';
import {
  type Channel,
  type Message,
  type MessagePage,
  type ReactionValue,
  deleteMessage,
  editMessage,
  pinMessage,
  removeReaction,
  sendMessage,
  setReaction,
  unpinMessage,
} from './api.ts';
import { AroundWindow, type WindowCenter } from './AroundWindow.tsx';
import { PinnedBar, quotedSender } from './Quote.tsx';
import { useAttachmentExpiry } from './Attachments.tsx';
import { channelLabel } from './channelLabel.ts';
import { UploadComposer } from './UploadComposer.tsx';
import { useUploads } from './uploads.ts';
import { useChatSignals } from './presence.ts';
import { PresenceSummary, memberCountLine } from './PresenceSummary.tsx';
import { ChatActions } from './ChatActions.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { TypingIndicator } from './TypingIndicator.tsx';
import { aroundPrefix, channelKey, messagesKey } from './keys.ts';
import { ArrowDownIcon, CloseIcon, SearchIcon, SendIcon } from './icons.tsx';
import { SearchPanel } from './SearchPanel.tsx';
import { MessageBody } from './MessageBody.tsx';
import { EmojiPicker } from './EmojiPicker.tsx';
import { MessageMenu, type PinAction } from './MessageMenu.tsx';
import { MessageRow } from './MessageRow.tsx';
import { revealRow } from './reveal.ts';
import { type MessagePlace, messagePlaces } from './messageGroups.ts';
import { useReadMarkers } from './readMarkers.ts';
import { chatRefetch, scheduleChatReads } from './refetch.ts';
import { HistoryRefresh } from './historyRefresh.ts';
import type { ChatTexts } from './translations.ts';

const composerMaximumRows = 8;

const bottomTolerance = 24;

const lineBreakInputs: ReadonlySet<string> = new Set(['insertLineBreak', 'insertParagraph']);

function sendsOnEnter(event: KeyboardEvent<HTMLTextAreaElement>, phone: boolean): boolean {
  return (
    !phone &&
    event.key === 'Enter' &&
    !event.shiftKey &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.nativeEvent.isComposing
  );
}

function fitComposerRows(field: HTMLTextAreaElement): void {
  field.rows = 1;
  while (field.scrollHeight > field.clientHeight && field.rows < composerMaximumRows) {
    field.rows += 1;
  }
}

export function DeleteMessageForm({
  messageId,
  texts,
  headingId,
  consequenceId,
  cancelRef,
  unavailable,
  unavailableReason,
  onBusy,
  onDeleted,
  onFailed,
  onCancel,
}: {
  readonly messageId: string;
  readonly texts: ChatTexts;
  readonly headingId: string;
  readonly consequenceId: string;
  readonly cancelRef: RefObject<HTMLButtonElement | null>;
  readonly unavailable: boolean;
  readonly unavailableReason: string | undefined;
  readonly onBusy: (busy: boolean) => void;
  readonly onDeleted: () => void;
  readonly onFailed: (error: ApiError) => void;
  readonly onCancel: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);

  function confirm(): void {
    if (sending || unavailable) return;
    setSending(true);
    setFailure(null);
    onBusy(true);
    deleteMessage(client, messageId).then(
      () => {
        onBusy(false);
        onDeleted();
      },
      (thrown: unknown) => {
        const error = asApiError(thrown);
        setSending(false);
        setFailure(error);
        onBusy(false);
        onFailed(error);
      },
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 id={headingId} className="text-heading">
        {texts.deleteTitle}
      </h2>
      <p id={consequenceId}>{texts.deleteConsequence}</p>
      {failure === null ? null : <FormAlert>{errorMessage(t, failure, null)}</FormAlert>}
      <FormActions>
        <ActionButton
          busy={sending}
          unavailable={unavailable}
          unavailableReason={unavailableReason}
          onClick={confirm}
          className={dangerFilledButtonClass}
        >
          {texts.deleteConfirm}
        </ActionButton>
        <ActionButton
          ref={cancelRef}
          busy={false}
          unavailable={sending}
          onClick={onCancel}
          className={quietButtonClass}
        >
          {texts.cancel}
        </ActionButton>
      </FormActions>
    </div>
  );
}

function ComposerSubmit({
  composer,
  busy,
  unavailable,
  unavailableReason,
  label,
  editing,
}: {
  readonly composer: RefObject<HTMLTextAreaElement | null>;
  readonly busy: boolean;
  readonly unavailable: boolean;
  readonly unavailableReason: string | undefined;
  readonly label: string;
  readonly editing: boolean;
}): ReactElement {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const element = button.current;
    const field = composer.current;
    return (): void => {
      if (element !== null && document.activeElement === element && field?.isConnected === true) field.focus();
    };
  }, [composer]);
  return (
    <ActionButton
      hint={!editing}
      ref={button}
      type="submit"
      busy={busy}
      unavailable={unavailable}
      unavailableReason={unavailableReason}
      label={label}
      className={
        editing
          ? primaryButtonClass
          : 'inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent hover:bg-accent-hover aria-disabled:opacity-60 desktop:pointer-fine:size-10'
      }
    >
      {editing ? label : <SendIcon size={20} />}
    </ActionButton>
  );
}

export const MessageKeyContext = createContext<() => string>(() => crypto.randomUUID());

function messageIsEditable(message: Message | undefined, writable: boolean, now: number): boolean {
  return (
    message !== undefined &&
    writable &&
    message.own &&
    !message.deleted &&
    !message.erased &&
    now - Date.parse(message.created_at) <= 24 * 60 * 60 * 1000
  );
}

export function Conversation({
  channel,
  texts,
  onUnavailable,
  channelError,
  refreshChannel,
  revision = 0,
  back = null,
  phone,
}: {
  readonly revision?: number;
  readonly back?: ReactNode;
  readonly phone: boolean;
  readonly channel: Channel;
  readonly texts: ChatTexts;
  readonly onUnavailable: () => void;
  readonly channelError: ApiError | null;
  readonly refreshChannel: () => Promise<QueryObserverResult<Channel>>;
}): ReactElement {
  const client = useApiClient();
  const cache = useQueryClient();
  const scheduler = useScheduler();
  const newKey = useContext(MessageKeyContext);
  const me = useSignedInAccount();
  const session = useSession();
  const presence = useChatSignals(channel, me.id, me.role, revision);
  const [ownership] = useState(() => ({
    epoch: session.currentEpoch(),
    query: cache.getQueryCache().find({ queryKey: channelKey(channel.id), exact: true }),
  }));
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const membersListId = useId();
  const searchReturn = useRef(false);
  useLayoutEffect(() => {
    if (!searchOpen && searchReturn.current) {
      searchReturn.current = false;
      searchButton.current?.focus();
    }
  }, [searchOpen]);
  const list = useRef<HTMLOListElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const pendingEnter = useRef<{ readonly repeat: boolean } | null>(null);
  const conflictContainer = useRef<HTMLDivElement>(null);
  const alive = useRef(true);
  const [draft, setDraft] = useState('');
  const [openMenuMessageId, setOpenMenuMessageId] = useState<string | null>(null);
  const [menuOpenRequest, setMenuOpenRequest] = useState(0);
  const copyCount = useRef(0);
  const copyGeneration = useRef(0);
  const [copyNotice, setCopyNotice] = useState<{ readonly result: CopyResult; readonly count: number } | null>(null);
  const copyAlert = useRef<HTMLParagraphElement>(null);
  const emojiCaret = useRef<number | null>(null);
  const [emojiInsertion, setEmojiInsertion] = useState(0);
  useLayoutEffect(() => {
    if (copyNotice?.result === 'failed') copyAlert.current?.focus();
  }, [copyNotice]);
  useLayoutEffect(() => {
    const caret = emojiCaret.current;
    if (caret === null) return;
    emojiCaret.current = null;
    composer.current?.focus();
    composer.current?.setSelectionRange(caret, caret);
  }, [draft, emojiInsertion]);
  function changeDraft(value: string): void {
    setDraft(value);
    if (value.trim() === '') presence.stopTyping();
    else presence.startTyping();
  }
  function clearCopyNotice(): void {
    copyGeneration.current += 1;
    setCopyNotice(null);
  }
  function openMenu(messageId: string): void {
    clearCopyNotice();
    setOpenMenuMessageId(messageId);
    setMenuOpenRequest((count) => count + 1);
  }
  const [editing, setEditing] = useState<Message | null>(null);
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const replySnapshot = useRef<Message | null>(null);
  const [detached, setDetached] = useState<WindowCenter | null>(null);
  const [windowItems, setWindowItems] = useState<readonly Message[]>([]);
  const returning = useRef(false);
  const savedDraft = useRef('');
  const editGeneration = useRef(0);
  const conflictRefresh = useRef<{ readonly cancel: () => void } | null>(null);
  const [conflict, setConflict] = useState<{
    readonly generation: number;
    readonly latest: Message | null;
    readonly error: ApiError | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [validation, setValidation] = useState<
    'emptyBody' | 'tooLong' | 'tooManyFiles' | 'waitingUploads' | 'replyUnavailable' | null
  >(null);
  const submission = useRef<{ readonly body: string; readonly attachments: string; readonly key: string } | null>(null);
  const uploads = useUploads(channel.id, channel.writable, isAlive);
  const attachmentGuard = useChatWrite(busy, !channel.writable || !me.email_verified || editing !== null);
  const uploadError = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (validation === 'tooManyFiles' || validation === 'waitingUploads') uploadError.current?.focus();
  }, [validation]);
  const guard = useChatWrite(busy, !channel.writable);
  const deletion = useChatWrite(busy);
  const [deleting, setDeleting] = useState<{ readonly message: Message; readonly channelId: string } | null>(null);
  const [deletedMeanwhile, setDeletedMeanwhile] = useState<{
    readonly messageId: string;
    readonly count: number;
  } | null>(null);
  const [settledDeletion, setSettledDeletion] = useState<{ readonly messageId: string } | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const deleteOpener = useRef<HTMLElement | null>(null);
  const keepMessage = useRef<HTMLButtonElement>(null);
  const deleteHeadingId = useId();
  const deleteConsequenceId = useId();
  const id = useId();
  const olderThan = useRef<number | null>(null);
  const newest = useRef<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const oldestShown = useRef<number | null>(null);
  const olderRequest = useRef<AbortController | null>(null);
  const fileRefreshPaused = useRef(false);
  const fileRefresh = useRef<{ readonly promise: Promise<boolean>; readonly cancel: () => void } | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [history] = useState(
    () =>
      new HistoryRefresh(cache, client, channel.id, isAlive, onUnavailable, () => {
        chatRefetch(cache, scheduler).changed(channel.id);
      }),
  );
  useEffect(() => chatRefetch(cache, scheduler).mount(channel.id, history), [cache, scheduler, channel.id, history]);
  const query = useQuery({
    queryKey: messagesKey(channel.id),
    queryFn: ({ signal }): Promise<MessagePage> => history.full(signal, () => oldestShown.current),
    retry: false,
  });
  const messages = useMemo(() => [...(query.data?.items ?? [])].sort((a, b) => a.seq - b.seq), [query.data]);
  const loadedReply =
    replyToId === null
      ? undefined
      : (messages.find((item) => item.id === replyToId) ??
        (detached === null ? undefined : windowItems.find((item) => item.id === replyToId)));
  const replyTo = replyToId === null ? null : (loadedReply ?? replySnapshot.current);
  const replyLost = loadedReply !== undefined && (loadedReply.deleted || loadedReply.erased);
  if (replyLost) {
    setReplyToId(null);
    setValidation('replyUnavailable');
  }
  const historyPane = useRef<HTMLDivElement>(null);
  const historyContent = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const lastShown = useRef<string | null>(null);
  const lastShownSeq = useRef(0);
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const [unseen, setUnseen] = useState(0);
  const jumpButton = useRef<HTMLButtonElement>(null);
  const reachedBottom = (): void => {
    if (jumpButton.current !== null && document.activeElement === jumpButton.current) composer.current?.focus();
    setAwayFromBottom(false);
    setUnseen(0);
  };
  const rememberBottom = (): void => {
    const element = historyPane.current;
    if (detached !== null) {
      atBottom.current = false;
      setAwayFromBottom(true);
    } else if (element !== null) {
      atBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight <= bottomTolerance;
      if (atBottom.current) reachedBottom();
      else setAwayFromBottom(true);
    }
  };
  const latestMessage = messages.at(-1);
  useLayoutEffect(() => {
    const element = historyPane.current;
    if (element === null || latestMessage === undefined || latestMessage.id === lastShown.current) {
      return;
    }
    const opening = lastShown.current === null;
    const previousSeq = lastShownSeq.current;
    lastShown.current = latestMessage.id;
    lastShownSeq.current = Math.max(previousSeq, latestMessage.seq);
    if (opening || (detached === null && (atBottom.current || latestMessage.own))) {
      element.scrollTop = element.scrollHeight;
      atBottom.current = true;
      reachedBottom();
    } else {
      const arrived = messages.filter((message) => message.seq > previousSeq && !message.own).length;
      if (arrived > 0) setUnseen((count) => count + arrived);
    }
  }, [latestMessage, messages, detached]);
  function jumpToLatest(): void {
    if (detached !== null) {
      returning.current = true;
      setDetached(null);
    }
    const pane = historyPane.current;
    if (pane !== null) pane.scrollTop = pane.scrollHeight;
    atBottom.current = true;
    composer.current?.focus();
    reachedBottom();
  }
  useLayoutEffect(() => {
    const pane = historyPane.current;
    if (detached !== null || !returning.current || pane === null) return;
    returning.current = false;
    pane.scrollTop = pane.scrollHeight;
    atBottom.current = true;
  }, [detached]);
  function shownRow(target: string): HTMLElement | null {
    for (const row of historyContent.current?.querySelectorAll<HTMLElement>('[data-row]') ?? []) {
      if (row.dataset.row === target && row.closest('[hidden]') === null) return row;
    }
    return null;
  }
  function jumpTo(seq: number, target: string): void {
    const row = shownRow(target);
    if (row !== null) {
      revealRow(row);
      return;
    }
    atBottom.current = false;
    setAwayFromBottom(true);
    setDetached({ seq, target });
  }
  const places = useMemo(() => messagePlaces(messages, me.language, me.timezone), [messages, me.language, me.timezone]);
  useLayoutEffect(() => {
    const field = composer.current;
    if (field === null) {
      return;
    }
    const keepBottom = atBottom.current;
    fitComposerRows(field);
    const pane = historyPane.current;
    if (keepBottom && pane !== null) {
      pane.scrollTop = pane.scrollHeight;
      atBottom.current = true;
    }
  }, [draft]);
  const unavailable = query.isError && asApiError(query.error).status === 404;
  useEffect(() => {
    const pane = historyPane.current;
    const content = historyContent.current;
    if (unavailable || pane === null || content === null) {
      return;
    }
    const keepPinned = (): void => {
      if (atBottom.current) {
        pane.scrollTop = pane.scrollHeight;
      }
    };
    window.addEventListener('resize', keepPinned);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(keepPinned);
    observer?.observe(pane);
    observer?.observe(content);
    return (): void => {
      observer?.disconnect();
      window.removeEventListener('resize', keepPinned);
    };
  }, [unavailable]);
  useEffect(() => {
    const field = composer.current;
    if (unavailable || field === null || typeof ResizeObserver === 'undefined') return undefined;
    let fittedWidth: number | null = null;
    let pendingFit = 0;
    const observer = new ResizeObserver((entries) => {
      const width = entries.at(-1)?.contentBoxSize[0]?.inlineSize;
      if (width === undefined || width === fittedWidth) return;
      fittedWidth = width;
      cancelAnimationFrame(pendingFit);
      pendingFit = requestAnimationFrame(() => {
        fitComposerRows(field);
      });
    });
    observer.observe(field);
    return (): void => {
      cancelAnimationFrame(pendingFit);
      observer.disconnect();
    };
  }, [unavailable]);
  useEffect(() => {
    const field = composer.current;
    if (unavailable || field === null) return undefined;
    const sendInsteadOfLineBreak = (event: Event): void => {
      const enter = pendingEnter.current;
      if (enter === null || !(event instanceof InputEvent) || !lineBreakInputs.has(event.inputType)) return;
      pendingEnter.current = null;
      event.preventDefault();
      if (!enter.repeat) field.form?.requestSubmit();
    };
    field.addEventListener('beforeinput', sendInsteadOfLineBreak);
    return (): void => {
      field.removeEventListener('beforeinput', sendInsteadOfLineBreak);
    };
  }, [unavailable]);
  useAttachmentExpiry(detached === null ? messages : [...messages, ...windowItems], refreshAttachments, isAlive);
  useEffect(() => {
    const first = messages[0];
    if (first !== undefined) oldestShown.current = first.seq;
  }, [messages]);
  const read = useReadMarkers(
    channel.id,
    list,
    messages.map((message) => `${message.id}:${String(message.version)}`).join(','),
  );
  useFocusAfterRemovedRow(
    list,
    messages.map((message) => message.id),
    null,
    heading,
  );

  useEffect(() => {
    const pause = (): void => {
      fileRefreshPaused.current = true;
      fileRefresh.current?.cancel();
      fileRefresh.current = null;
    };
    const resume = (): void => {
      fileRefreshPaused.current = document.visibilityState === 'hidden';
    };
    const visibility = (): void => {
      if (document.visibilityState === 'hidden') pause();
      else resume();
    };
    window.addEventListener('pagehide', pause);
    window.addEventListener('pageshow', resume);
    document.addEventListener('visibilitychange', visibility);
    return (): void => {
      window.removeEventListener('pagehide', pause);
      window.removeEventListener('pageshow', resume);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);
  useEffect(() => {
    alive.current = true;
    heading.current?.focus();
    return (): void => {
      alive.current = false;
      conflictRefresh.current?.cancel();
      conflictRefresh.current = null;
      olderRequest.current?.abort();
      fileRefresh.current?.cancel();
      fileRefresh.current = null;
    };
  }, []);
  useEffect(() => {
    if (query.isError && asApiError(query.error).status === 404) onUnavailable();
  }, [query.isError, query.error, onUnavailable]);
  useLayoutEffect(() => {
    const before = olderThan.current;
    if (before !== null && !loadingOlder) {
      const first = messages.find((message) => message.seq < before);
      if (first !== undefined) {
        list.current?.querySelector<HTMLElement>(`[data-seq="${String(first.seq)}"]`)?.focus();
        olderThan.current = null;
        const pane = historyPane.current;
        if (pane !== null) {
          atBottom.current = pane.scrollHeight - pane.scrollTop - pane.clientHeight <= bottomTolerance;
        }
      }
    }
  }, [messages, loadingOlder]);
  useEffect(() => {
    const previous = newest.current;
    const last = messages.at(-1)?.seq;
    if (last === undefined) return;
    newest.current = Math.max(previous ?? 0, last);
    if (previous !== null && messages.some((message) => message.seq > previous && !message.own))
      setAnnouncement(`${texts.newMessages} (${String(last)})`);
  }, [messages, texts.newMessages]);

  const resolutionAvailable =
    conflict?.latest != null &&
    messageIsEditable(
      messages.find((message) => message.id === conflict.latest?.id),
      channel.writable,
      scheduler.wallClock(),
    );
  useFocusAfterRemovedRow(conflictContainer, resolutionAvailable ? ['conflict'] : [], null, composer);
  if (conflict?.latest != null && !resolutionAvailable) setConflict({ ...conflict, latest: null });

  function isAlive(): boolean {
    const current = cache.getQueryCache().find({ queryKey: channelKey(channel.id), exact: true });
    return (
      alive.current &&
      session.currentEpoch() === ownership.epoch &&
      current !== undefined &&
      current === ownership.query &&
      !(current.state.status === 'error' && asApiError(current.state.error).status === 404)
    );
  }
  function copyBody(body: string): void {
    const generation = copyGeneration.current;
    const result = copyText(navigator.clipboard, body);
    void result.then((outcome) => {
      if (!isAlive() || copyGeneration.current !== generation) return;
      copyCount.current += 1;
      setCopyNotice({ result: outcome, count: copyCount.current });
    });
  }
  function shownUndeleted(messageId: string): boolean {
    const pages = [
      cache.getQueryData<MessagePage>(messagesKey(channel.id)),
      ...cache
        .getQueriesData<MessagePage>({ queryKey: aroundPrefix(channel.id), type: 'active' })
        .map(([, page]) => page),
    ];
    return pages.some(
      (page) => page?.items.some((item) => item.id === messageId && !item.deleted && !item.erased) ?? false,
    );
  }
  function focusMessage(messageId: string): void {
    for (const row of list.current?.querySelectorAll<HTMLElement>('[data-row]') ?? []) {
      if (row.dataset.row === messageId) {
        row.focus();
        return;
      }
    }
    heading.current?.focus();
  }
  async function showOlder(): Promise<void> {
    if (!isAlive()) return;
    const cursor = query.data?.next_cursor;
    if (cursor == null) return;
    setLoadingOlder(true);
    const request = new AbortController();
    olderRequest.current = request;
    try {
      const page = await history.older(request.signal);
      if (page === null || !isAlive() || request.signal.aborted) {
        rememberBottom();
        return;
      }
      const first = page.items.at(-1);
      if (first === undefined) rememberBottom();
      else oldestShown.current = Math.min(oldestShown.current ?? first.seq, first.seq);
    } catch (error: unknown) {
      if (isAlive() && !request.signal.aborted) {
        olderThan.current = null;
        rememberBottom();
        const refusal = asApiError(error);
        if (refusal.status === 404) onUnavailable();
        else setFailure(refusal);
      }
    } finally {
      if (isAlive()) setLoadingOlder(false);
    }
  }
  function refreshAttachments(): Promise<boolean> {
    if (!isAlive() || fileRefreshPaused.current || document.visibilityState === 'hidden') return Promise.resolve(false);
    if (fileRefresh.current !== null) return fileRefresh.current.promise;
    let cancel = (): void => undefined;
    const promise = new Promise<boolean>((resolve) => {
      const cancelStart = scheduler.schedule(1000, () => {
        if (!isAlive() || fileRefreshPaused.current || document.visibilityState === 'hidden') {
          fileRefresh.current = null;
          resolve(false);
          return;
        }
        void Promise.all([
          cache.invalidateQueries({ queryKey: messagesKey(channel.id) }, { cancelRefetch: false }),
          cache.invalidateQueries({ queryKey: aroundPrefix(channel.id) }, { cancelRefetch: false }),
        ]).then(() => {
          fileRefresh.current = null;
          resolve(isAlive() && !fileRefreshPaused.current && document.visibilityState !== 'hidden');
        });
      });
      cancel = (): void => {
        cancelStart();
        resolve(false);
      };
    });
    fileRefresh.current = { promise, cancel };
    return promise;
  }
  function chooseFiles(files: readonly File[]): void {
    attachmentGuard.run(() => {
      if (!isAlive()) return;
      if (!uploads.queue.add(files)) setValidation('tooManyFiles');
      else setValidation(null);
    });
  }
  async function reload(): Promise<void> {
    scheduleChatReads(cache, scheduler);
    await Promise.all([
      cache.invalidateQueries({ queryKey: messagesKey(channel.id) }),
      cache.invalidateQueries({ queryKey: channelKey(channel.id) }),
      cache.invalidateQueries({ queryKey: aroundPrefix(channel.id) }),
    ]);
  }
  function canResolve(message: Message): boolean {
    const currentChannel = cache.getQueryData<Channel>(channelKey(channel.id));
    const currentMessage = cache
      .getQueryData<MessagePage>(messagesKey(channel.id))
      ?.items.find((item) => item.id === message.id);
    return isAlive() && messageIsEditable(currentMessage, currentChannel?.writable === true, scheduler.wallClock());
  }
  async function refreshConflict(messageId: string, generation: number): Promise<void> {
    if (!isAlive() || editGeneration.current !== generation) return;
    setConflict({ generation, latest: null, error: null });
    const historyUpdates = cache.getQueryState(messagesKey(channel.id))?.dataUpdateCount ?? 0;
    const channelUpdates = cache.getQueryState(channelKey(channel.id))?.dataUpdateCount ?? 0;
    scheduleChatReads(cache, scheduler);
    conflictRefresh.current?.cancel();
    let cancel = (): void => undefined;
    const cancelled = new Promise<null>((resolve) => {
      cancel = (): void => {
        resolve(null);
      };
    });
    const request = { cancel };
    conflictRefresh.current = request;
    const results = await Promise.race([Promise.all([query.refetch(), refreshChannel()]), cancelled]).finally(() => {
      request.cancel();
      if (conflictRefresh.current === request) conflictRefresh.current = null;
    });
    if (results === null || !isAlive() || editGeneration.current !== generation) return;
    const [historyResult, channelResult] = results;
    const history = cache.getQueryState<MessagePage>(messagesKey(channel.id));
    const detail = cache.getQueryState<Channel>(channelKey(channel.id));
    const fresh =
      historyResult.isSuccess &&
      channelResult.isSuccess &&
      history !== undefined &&
      history.dataUpdateCount > historyUpdates &&
      detail !== undefined &&
      detail.dataUpdateCount > channelUpdates;
    if (!fresh) {
      setConflict({ generation, latest: null, error: asApiError(historyResult.error ?? channelResult.error) });
      return;
    }
    const latest = historyResult.data.items.find((item) => item.id === messageId);
    if (latest !== undefined && canResolve(latest)) setConflict({ generation, latest, error: null });
  }
  function resolveConflict(useLatest: boolean): void {
    const latest = conflict?.latest;
    if (latest == null || conflict?.generation !== editGeneration.current || !canResolve(latest)) return;
    setEditing(latest);
    if (useLatest) setDraft(latest.body ?? '');
    setConflict(null);
    setFailure(null);
    composer.current?.focus();
  }
  function cancelEdit(): void {
    if (editing === null) return;
    editGeneration.current += 1;
    conflictRefresh.current?.cancel();
    conflictRefresh.current = null;
    setConflict(null);
    presence.stopTyping();
    focusMessage(editing.id);
    setEditing(null);
    setDraft(savedDraft.current);
    setFailure(null);
  }
  async function submit(): Promise<void> {
    if (!isAlive() || conflict !== null) return;
    const generation = editGeneration.current;
    const body = draft;
    const attachments =
      editing === null
        ? uploads.items.flatMap((item) => (item.uploaded === null ? [] : [item.uploaded.id]))
        : editing.attachments.map((item) => item.id);
    if (editing === null && uploads.items.some((item) => item.state !== 'ready')) {
      setValidation('waitingUploads');
      return;
    }
    if (body.trim() === '' && attachments.length === 0) {
      setValidation('emptyBody');
      return;
    }
    if (Array.from(body).length > 4000) {
      setValidation('tooLong');
      return;
    }
    presence.stopTyping();
    setValidation(null);
    setFailure(null);
    setBusy(true);
    const original = editing;
    try {
      if (original === null) {
        const replying = replyTo?.id ?? null;
        const attachmentKey = JSON.stringify([attachments, replying]);
        if (submission.current?.body !== body || submission.current.attachments !== attachmentKey)
          submission.current = { body, attachments: attachmentKey, key: newKey() };
        await sendMessage(client, channel.id, body, submission.current.key, attachments, replying);
      } else {
        await editMessage(client, original, body);
      }
      if (!isAlive() || editGeneration.current !== generation) return;
      clearCopyNotice();
      submission.current = null;
      if (original === null) {
        uploads.queue.clear();
        setReplyToId(null);
        if (detached !== null) {
          returning.current = true;
          setDetached(null);
        }
      }
      setDraft(original === null ? '' : savedDraft.current);
      setEditing(null);
      await reload();
      if (isAlive() && editGeneration.current === generation) {
        if (original === null) composer.current?.focus();
        else focusMessage(original.id);
      }
    } catch (error: unknown) {
      if (isAlive() && editGeneration.current === generation) {
        const refusal = asApiError(error);
        if (original === null && refusal.fieldCode('body.reply_to_message_id') !== undefined) {
          setReplyToId(null);
          setValidation('replyUnavailable');
          void reload();
          return;
        }
        setFailure(refusal);
        if (refusal.status === 404) void reload();
        if (refusal.code === 'conflict' && original !== null) {
          setConflict({ generation, latest: null, error: null });
          void refreshConflict(original.id, generation);
        } else if (refusal.code === 'channel_read_only') void reload();
      }
    } finally {
      if (isAlive()) setBusy(false);
    }
  }
  async function changePin(message: Message, action: PinAction): Promise<void> {
    if (!isAlive()) return;
    setFailure(null);
    setBusy(true);
    try {
      if (action === 'pin') await pinMessage(client, channel.id, message.id);
      else await unpinMessage(client, channel.id);
      if (isAlive()) await refreshChannel();
    } catch (error: unknown) {
      if (isAlive()) setFailure(asApiError(error));
    } finally {
      if (isAlive()) setBusy(false);
    }
  }
  function reactionRemains(messageId: string, reaction: ReactionValue): boolean {
    const pages = [
      cache.getQueryData<MessagePage>(messagesKey(channel.id)),
      ...cache
        .getQueriesData<MessagePage>({ queryKey: aroundPrefix(channel.id), type: 'active' })
        .map(([, page]) => page),
    ];
    return pages.some(
      (page) =>
        page?.items.some(
          (item) => item.id === messageId && item.reactions.some((shown) => shown.reaction === reaction),
        ) ?? false,
    );
  }
  function focusShownMessage(messageId: string): void {
    (shownRow(messageId) ?? heading.current)?.focus();
  }
  async function changeReaction(
    message: Message,
    reaction: ReactionValue | null,
    toggled: ReactionValue | null = null,
  ): Promise<void> {
    if (!isAlive()) return;
    setFailure(null);
    setBusy(true);
    try {
      if (reaction === null) await removeReaction(client, message.id);
      else await setReaction(client, message.id, reaction);
      if (!isAlive()) return;
      await reload();
      if (isAlive() && toggled !== null && !reactionRemains(message.id, toggled)) focusShownMessage(message.id);
    } catch (error: unknown) {
      if (isAlive()) {
        setFailure(asApiError(error));
        await reload();
      }
    } finally {
      if (isAlive()) setBusy(false);
    }
  }
  async function unpinFromBar(): Promise<void> {
    if (!isAlive()) return;
    setFailure(null);
    setBusy(true);
    try {
      await unpinMessage(client, channel.id);
      if (isAlive()) await refreshChannel();
      if (isAlive()) heading.current?.focus();
    } catch (error: unknown) {
      if (isAlive()) setFailure(asApiError(error));
    } finally {
      if (isAlive()) setBusy(false);
    }
  }
  function menuOf(message: Message): ReactNode {
    if (message.deleted || message.erased) return null;
    const editable =
      message.own && channel.writable && scheduler.wallClock() - Date.parse(message.created_at) <= 24 * 60 * 60 * 1000;
    const canDelete = message.own || me.role === 'tutor';
    const pinned = channel.pinned?.message_id === message.id;
    const pin: PinAction | null = me.role !== 'tutor' ? null : pinned ? 'unpin' : channel.writable ? 'pin' : null;
    const reply = channel.writable
      ? (): void => {
          replySnapshot.current = message;
          setReplyToId(message.id);
          setValidation(null);
          composer.current?.focus();
        }
      : null;
    const reaction = channel.writable
      ? { current: message.reactions.find((item) => item.mine)?.reaction ?? null }
      : null;
    const body = message.body;
    const canCopy = body !== null && body !== '';
    if (!canDelete && pin === null && reply === null && reaction === null && !canCopy) return null;
    return (
      <MessageMenu
        open={openMenuMessageId === message.id}
        openRequest={menuOpenRequest}
        onOpenChange={(open) => {
          if (open) openMenu(message.id);
          else setOpenMenuMessageId((current) => (current === message.id ? null : current));
        }}
        onCopy={
          canCopy
            ? (): void => {
                copyBody(body);
              }
            : null
        }
        texts={texts}
        editable={editable}
        busy={busy}
        reaction={reaction}
        onReact={(value) => {
          deletion.run(() => {
            void changeReaction(message, value);
          });
        }}
        onReply={editing === null ? reply : null}
        pin={pin}
        onPin={(action) => {
          deletion.run(() => {
            void changePin(message, action);
          });
        }}
        onEdit={() => {
          guard.run(() => {
            editGeneration.current += 1;
            conflictRefresh.current?.cancel();
            conflictRefresh.current = null;
            setConflict(null);
            if (editing === null) savedDraft.current = draft;
            setEditing(message);
            setDraft(message.body ?? '');
            setFailure(null);
            composer.current?.focus();
          });
        }}
        onDelete={
          canDelete
            ? (): void => {
                deleteOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
                setDeleting({ message, channelId: channel.id });
              }
            : null
        }
      />
    );
  }
  function rowOf(message: Message, place: MessagePlace, tracked: boolean): ReactElement {
    const menu = menuOf(message);
    return (
      <MessageRow
        key={message.id}
        message={message}
        place={place}
        texts={texts}
        language={me.language}
        timeZone={me.timezone}
        groupChat={channel.kind === 'group'}
        refresh={refreshAttachments}
        tracked={tracked}
        peerReadSeq={channel.peer_read_seq}
        reactable={channel.writable}
        onToggleReaction={(value, mine) => {
          deletion.run(() => {
            void changeReaction(message, mine ? null : value, value);
          });
        }}
        onJump={(quote) => {
          jumpTo(quote.seq, quote.message_id);
        }}
        menu={menu}
        onOpenMenu={
          menu === null
            ? null
            : (): void => {
                openMenu(message.id);
              }
        }
      />
    );
  }
  async function settleDeletion(messageId: string): Promise<void> {
    if (!isAlive()) return;
    setFailure(null);
    await reload();
    if (isAlive()) setSettledDeletion({ messageId });
  }
  useEffect(() => {
    if (settledDeletion === null) return;
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [])];
    const row = rows.find((candidate) => candidate.dataset.row === settledDeletion.messageId);
    (row ?? heading.current)?.focus();
  }, [settledDeletion]);
  useEffect(() => {
    if (deletedMeanwhile === null) return;
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [])];
    const row = rows.find((candidate) => candidate.dataset.row === deletedMeanwhile.messageId);
    (row ?? heading.current)?.focus();
  }, [deletedMeanwhile]);
  if (unavailable)
    return (
      <>
        {back}
        <FocusedNotice message={texts.unavailable} />
      </>
    );
  const title = (
    <h2 ref={heading} tabIndex={-1} dir="auto" className="min-w-0 text-heading [overflow-wrap:anywhere] outline-none">
      {channelLabel(channel, texts)}
    </h2>
  );
  const tutorView = me.role === 'tutor';
  const group = channel.kind === 'group';
  const secondLine = group
    ? tutorView
      ? memberCountLine(
          texts,
          me.language,
          (channel.members ?? []).filter((member) => member.user_id !== me.id).length,
          presence.peers.filter((peer) => peer.online === true).length,
        )
      : (channel.tutor?.name ?? null)
    : presence.peers.some((peer) => peer.online === true)
      ? texts.online
      : channel.unconfirmed
        ? texts.unconfirmed
        : null;
  const headerLinkId = tutorView ? (group ? channel.group_id : channel.relationship_id) : undefined;
  const headerLink =
    headerLinkId === undefined
      ? null
      : {
          to: group ? `/groups/${encodeURIComponent(headerLinkId)}` : `/students/${encodeURIComponent(headerLinkId)}`,
          label: group ? texts.group : texts.card,
          menuLabel: group ? texts.groupCard : texts.card,
        };
  const membersShown = membersOpen && tutorView && group && presence.peers.length > 0;
  const sendShown = editing !== null || draft.trim() !== '' || uploads.items.length > 0 || conflict !== null;
  const field = (
    <textarea
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
        chooseFiles(Array.from(event.dataTransfer.files));
      }}
      onPaste={(event) => {
        const pictures = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith('image/'));
        if (pictures.length > 0) {
          event.preventDefault();
          chooseFiles(pictures);
        }
      }}
      ref={composer}
      id={id}
      value={draft}
      readOnly={!channel.writable || busy}
      aria-disabled={guard.unavailable}
      aria-describedby={
        [phone ? null : `${id}-hint`, validation === null ? null : `${id}-error`]
          .filter((part) => part !== null)
          .join(' ') || undefined
      }
      placeholder={texts.composer}
      rows={1}
      className="min-h-11 min-w-0 flex-1 resize-none bg-transparent px-1 py-2.5 outline-none tablet:py-[11px]"
      onChange={(event) => {
        changeDraft(event.target.value);
      }}
      onBlur={presence.stopTyping}
      onKeyUp={() => {
        pendingEnter.current = null;
      }}
      onKeyDown={(event) => {
        pendingEnter.current = sendsOnEnter(event, phone) ? { repeat: event.repeat } : null;
        if (event.key === 'Escape' && editing !== null) {
          event.preventDefault();
          cancelEdit();
        } else if (event.key === 'Escape' && replyTo !== null) {
          event.preventDefault();
          setReplyToId(null);
        }
      }}
    />
  );
  const actions = (
    <>
      {sendShown ? (
        <ComposerSubmit
          composer={composer}
          busy={busy}
          unavailable={guard.unavailable || conflict !== null}
          unavailableReason={conflict !== null ? texts.resolveConflict : guard.reason}
          label={editing === null ? texts.send : texts.save}
          editing={editing !== null}
        />
      ) : null}
      {editing === null ? null : (
        <button type="button" className={quietButtonClass} onClick={cancelEdit}>
          {texts.cancel}
        </button>
      )}
    </>
  );
  if (deleting !== null && !busy && (deleting.channelId !== channel.id || !shownUndeleted(deleting.message.id))) {
    setDeleting(null);
    if (deleting.channelId === channel.id) {
      setDeletedMeanwhile((previous) => ({ messageId: deleting.message.id, count: (previous?.count ?? 0) + 1 }));
    }
  }
  const deleteDialog = (
    <ModalDialog
      open={deleting !== null}
      busy={deletingBusy}
      labelledBy={deleteHeadingId}
      describedBy={deleteConsequenceId}
      returnFocus={deleteOpener}
      initialFocus={keepMessage}
      onClose={() => {
        setDeleting(null);
      }}
    >
      {deleting === null ? null : (
        <DeleteMessageForm
          messageId={deleting.message.id}
          texts={texts}
          headingId={deleteHeadingId}
          consequenceId={deleteConsequenceId}
          cancelRef={keepMessage}
          unavailable={deletion.unavailable}
          unavailableReason={deletion.reason}
          onBusy={(sending) => {
            setBusy(sending);
            setDeletingBusy(sending);
          }}
          onDeleted={() => {
            const removed = deleting.message.id;
            setDeleting(null);
            void settleDeletion(removed);
          }}
          onFailed={() => {
            void reload();
          }}
          onCancel={() => {
            setDeleting(null);
          }}
        />
      )}
    </ModalDialog>
  );
  return (
    <section className={`flex min-w-0 flex-col gap-3 tablet:h-full tablet:min-h-0 ${phone ? ' min-h-0 flex-1' : ''}`}>
      {deleteDialog}
      <div data-chat-header="" className="flex min-w-0 items-center gap-1">
        {back}
        <div className="relative flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md">
          <Avatar
            name={channel.label_kind === null ? channelLabel(channel, texts) : ''}
            avatarId={null}
            size="medium"
            colour={channel.colour}
          />
          <div className="flex min-w-0 flex-1 flex-col">
            {title}
            {secondLine === null ? null : (
              <p dir="auto" data-header-line="" className="min-w-0 truncate text-small text-text-muted">
                {secondLine}
              </p>
            )}
          </div>
          {headerLink === null ? null : (
            <Link to={headerLink.to} aria-label={headerLink.label} className="absolute inset-0 rounded-md" />
          )}
        </div>
        <button
          ref={searchButton}
          type="button"
          data-hint=""
          aria-label={texts.searchOpen}
          aria-expanded={searchOpen}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md hover:bg-hover"
          onClick={() => {
            setSearchOpen((open) => !open);
          }}
        >
          <SearchIcon size={18} />
        </button>
        {tutorView ? (
          <ChatActions
            texts={texts}
            destination={headerLink === null ? null : { to: headerLink.to, label: headerLink.menuLabel }}
            members={
              group && presence.peers.length > 0
                ? {
                    listId: membersListId,
                    open: membersShown,
                    toggle: (): void => {
                      setMembersOpen((shown) => !shown);
                    },
                  }
                : null
            }
          />
        ) : null}
      </div>
      {membersShown ? (
        <div id={membersListId}>
          <PresenceSummary
            presence={presence}
            group={group}
            viewerRole={me.role}
            onlineLabel={texts.online}
            membersLabel={texts.members}
          />
        </div>
      ) : null}
      {searchOpen ? (
        <SearchPanel
          channelId={channel.id}
          texts={texts}
          language={me.language}
          timeZone={me.timezone}
          onUnavailable={onUnavailable}
          onClose={() => {
            searchReturn.current = true;
            setSearchOpen(false);
          }}
          onOpen={(message) => {
            jumpTo(message.seq, message.id);
          }}
        />
      ) : null}
      {channel.pinned === null ? null : (
        <PinnedBar
          pinned={channel.pinned}
          texts={texts}
          tutor={me.role === 'tutor'}
          busy={busy}
          onJump={(pinned) => {
            jumpTo(pinned.seq, pinned.message_id);
          }}
          onUnpin={() => {
            deletion.run(() => {
              void unpinFromBar();
            });
          }}
        />
      )}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <p aria-live="polite" className={channel.writable ? 'sr-only' : 'text-text-muted'}>
        {channel.writable ? '' : texts.readonly}
      </p>
      <div className={`relative flex min-w-0 flex-col tablet:min-h-0 tablet:flex-1 ${phone ? ' min-h-0 flex-1' : ''}`}>
        <div
          ref={historyPane}
          data-history-pane=""
          onScroll={rememberBottom}
          className={`relative flex min-w-0 flex-col tablet:min-h-0 tablet:flex-1 tablet:overflow-y-auto ${phone ? 'min-h-0 flex-1 overflow-y-auto' : ''}`}
        >
          <div ref={historyContent} className="flex min-w-0 shrink-0 flex-col gap-3">
            {query.isPending ? <DelayedLoading /> : null}
            {conflict?.error != null ||
            channelError !== null ||
            (conflict === null && query.isError && asApiError(query.error).status !== 404) ? (
              <LoadFailed
                error={conflict?.error ?? channelError ?? asApiError(query.error)}
                onRetry={() => {
                  if (conflict !== null && editing !== null) void refreshConflict(editing.id, conflict.generation);
                  else if (channelError !== null) void refreshChannel();
                  else void query.refetch();
                }}
              />
            ) : null}
            {detached === null && query.data?.next_cursor != null ? (
              <button
                type="button"
                className={quietButtonClass}
                aria-disabled={loadingOlder || query.isFetching}
                onClick={() => {
                  if (!loadingOlder && !query.isFetching) {
                    atBottom.current = false;
                    olderThan.current = messages[0]?.seq ?? null;
                    void showOlder();
                  }
                }}
              >
                {texts.older}
              </button>
            ) : null}
            {detached === null && query.isSuccess && messages.length === 0 ? <p>{texts.noMessages}</p> : null}
            <ol ref={list} aria-label={texts.history} hidden={detached !== null} className="flex flex-col px-1 pb-2">
              {messages.map((message, index) => {
                const place = places[index];
                return place === undefined ? null : rowOf(message, place, true);
              })}
            </ol>
            {detached === null ? null : (
              <AroundWindow
                channelId={channel.id}
                center={detached}
                texts={texts}
                language={me.language}
                timeZone={me.timezone}
                renderRow={(message, place) => rowOf(message, place, false)}
                onRecenter={setDetached}
                onItems={setWindowItems}
                onUnavailable={onUnavailable}
                onFocusLost={() => {
                  heading.current?.focus();
                }}
              />
            )}
            <TypingIndicator
              presence={presence}
              someoneTyping={texts.someoneTyping}
              namedTyping={(name) => texts.namedTyping.replace('{name}', name)}
            />
          </div>
        </div>
        {awayFromBottom || detached !== null ? (
          <button
            ref={jumpButton}
            type="button"
            data-hint=""
            aria-label={unseen > 0 ? texts.jumpToLatestNew.replace('{count}', String(unseen)) : texts.jumpToLatest}
            className="absolute right-4 bottom-3 inline-flex size-11 items-center justify-center rounded-full border border-border bg-surface text-icon shadow-raised hover:text-text"
            onClick={jumpToLatest}
          >
            <ArrowDownIcon size={18} />
            {unseen > 0 ? (
              <span
                aria-hidden="true"
                className="absolute -top-1.5 -right-1 min-w-5 rounded-full bg-accent px-1.5 text-center text-caption text-on-accent"
              >
                {unseen > 99 ? '99+' : unseen}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>
      {read.failed ? (
        <button type="button" className={quietButtonClass} onClick={read.retry}>
          {texts.retryRead}
        </button>
      ) : null}
      {failure === null ? null : <p role="alert">{errorMessage(t, failure, null)}</p>}
      <div ref={conflictContainer}>
        {conflict?.latest != null && resolutionAvailable ? (
          <section data-row="conflict" aria-label={texts.latestText} className="rounded-md border border-border p-3">
            <p>{texts.latestText}</p>
            <MessageBody body={conflict.latest.body ?? ''} />
            <button
              type="button"
              className={quietButtonClass}
              onClick={() => {
                resolveConflict(true);
              }}
            >
              {texts.useLatest}
            </button>
            <button
              type="button"
              className={quietButtonClass}
              onClick={() => {
                resolveConflict(false);
              }}
            >
              {texts.keepMine}
            </button>
          </section>
        ) : null}
      </div>
      {copyNotice === null ? null : copyNotice.result === 'failed' ? (
        <p key={copyNotice.count} ref={copyAlert} role="alert" tabIndex={-1} className="text-danger outline-none">
          {texts.copyFailed}
        </p>
      ) : (
        <LiveNotice key={copyNotice.count} message={texts.copied} />
      )}
      <form
        className={`flex shrink-0 flex-col gap-2 border-t border-border pt-3 ${phone ? ' pb-[env(safe-area-inset-bottom)]' : ''}`}
        onSubmit={(event) => {
          event.preventDefault();
          guard.run(() => {
            void submit();
          });
        }}
      >
        <label htmlFor={id} className="sr-only">
          {texts.composer}
        </label>
        {phone ? null : (
          <p id={`${id}-hint`} className="sr-only">
            {texts.composerHint}
          </p>
        )}
        {validation === null ? null : (
          <p ref={uploadError} role="alert" tabIndex={-1} id={`${id}-error`}>
            {texts[validation]}
          </p>
        )}
        {replyTo === null || editing !== null ? null : (
          <div className="flex items-center gap-2 border-l-2 border-accent bg-surface py-1 pr-1 pl-2">
            <div className="min-w-0 flex-1">
              <span className="block text-caption text-text-muted">
                {texts.replyingTo.split('{name}')[0]}
                <bdi>{quotedSender(replyTo, texts)}</bdi>
                {texts.replyingTo.split('{name}')[1]}
              </span>
              <span dir="auto" className="block truncate text-small">
                {Array.from(replyTo.body ?? '')
                  .slice(0, 120)
                  .join('') || texts.attachmentOnly}
              </span>
              {replyTo.sent_before_reclaim ? (
                <span className="block text-caption text-text-muted">{texts.reclaimed}</span>
              ) : null}
            </div>
            <button
              type="button"
              data-hint=""
              aria-label={texts.cancelReply}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-icon hover:bg-hover desktop:pointer-fine:size-8"
              onClick={() => {
                setReplyToId(null);
                composer.current?.focus();
              }}
            >
              <CloseIcon size={16} />
            </button>
          </div>
        )}
        <UploadComposer
          focusFallback={composer}
          field={field}
          actions={actions}
          emoji={
            <EmojiPicker
              texts={texts}
              writable={channel.writable}
              busy={busy}
              composer={composer}
              onChoose={(emoji) => {
                const field = composer.current;
                if (field === null) return;
                const start = field.selectionStart;
                const end = field.selectionEnd;
                emojiCaret.current = start + emoji.length;
                setEmojiInsertion((count) => count + 1);
                changeDraft(draft.slice(0, start) + emoji + draft.slice(end));
                field.focus();
              }}
            />
          }
          editing={editing !== null}
          items={uploads.items}
          texts={texts}
          confirmed={me.email_verified}
          busy={busy}
          unavailable={attachmentGuard.unavailable}
          reason={attachmentGuard.reason}
          choose={chooseFiles}
          remove={(key) => {
            uploads.queue.remove(key);
          }}
          retry={(key) => uploads.queue.retry(key)}
          language={me.language}
        />
      </form>
    </section>
  );
}
