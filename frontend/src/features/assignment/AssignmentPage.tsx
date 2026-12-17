import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';

import { useScheduler } from '../../app/clock.ts';
import { ModalDialog } from '../../components/ui/Dialog.tsx';
import {
  FormActions,
  FormAlert,
  errorMessage,
  primaryButtonClass,
  quietButtonClass,
} from '../../components/ui/Form.tsx';
import {
  DelayedLoading,
  LoadFailed,
  RefetchFailed,
  TextsLoadingPage,
  focusIsLost,
} from '../../components/ui/LoadState.tsx';
import { StudentHomeworkLinks } from '../program/StudentHomeworkLinks.tsx';
import { Page } from '../../components/ui/Page.tsx';
import { BackButton } from '../../components/ui/BackButton.tsx';
import { type ApiError, asApiError, useApiClient } from '../../lib/api/client.ts';
import { useSession, useSignedInAccount } from '../../lib/api/session.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { NotFoundContent } from '../../routes/NotFoundPage.tsx';
import {
  type Answer,
  type QuestionBlock,
  type SaveOutcome,
  type SentAnswer,
  type Submission,
  answered,
  assignmentsKey,
  emptyAnswer,
  fetchSubmission,
  isQuestion,
  sameAnswer,
  saveAnswers,
  submissionKey,
  submitWork,
} from './api.ts';
import { AnswerFiles, useFileDropGuard } from './AnswerFiles.tsx';
import { AnswerAutosave, type Refusal } from './autosave.ts';
import { firstFieldOf } from './focusQuestion.ts';
import { SaveStatus } from './SaveStatus.tsx';
import { DeadlineHint, ReclaimCue, StateLabel, TutorName, useNow } from './parts.tsx';
import { OverallFeedback, QuestionReview, RevealedPart } from './ReviewParts.tsx';
import { type Answering, AnswerRecovery, StudentBlocks, questionNumbers } from './StudentBlocks.tsx';
import { assignmentTextLoaders } from './texts.ts';
import { useSeenMarker } from './seenMarker.ts';

const expiryMarginMilliseconds = 30_000;
const minimumRefetchMilliseconds = 30_000;

type NoticeKind = 'changed' | 'submitted';

type FocusTarget =
  | { readonly kind: 'useOrHeading'; readonly version: number }
  | { readonly kind: 'useOrField'; readonly question: string }
  | { readonly kind: 'field'; readonly question: string };

type FileRefusalReason = 'storageFull' | 'unavailable';

interface FileRefusal {
  readonly reason: FileRefusalReason;
  readonly count: number;
}

function earliestExpiry(submission: Submission): number | null {
  const instants: string[] = [];
  for (const block of submission.blocks) {
    if (block.type !== 'material') {
      for (const resource of block.resources ?? []) instants.push(resource.expires_at);
    }
    if (block.type === 'material' && block.material !== null) {
      instants.push(block.material.expiresAt);
    }
    if (isQuestion(block)) {
      instants.push(...block.images.map((image) => image.expiresAt));
    }
  }
  for (const answer of submission.answers.values()) {
    instants.push(...answer.files.map((file) => file.expiresAt));
  }
  for (const item of submission.review?.items.values() ?? []) {
    instants.push(...item.correctedFiles.map((file) => file.expiresAt));
  }
  const times = instants.map((instant) => Date.parse(instant)).filter((time) => Number.isFinite(time));
  return times.length === 0 ? null : Math.min(...times);
}

const noEditableQuestions: ReadonlySet<string> = new Set();

function isWritable(submission: Submission): boolean {
  return ['not_started', 'draft', 'returned'].includes(submission.status);
}

function editableQuestions(submission: Submission): ReadonlySet<string> {
  return isWritable(submission) ? submission.editable : noEditableQuestions;
}

interface DraftAnswers {
  readonly local: ReadonlyMap<string, Answer>;
  readonly kept: ReadonlyMap<string, Answer>;
}

function emptyDraft(): DraftAnswers {
  return { local: new Map(), kept: new Map() };
}

function reconcileDraft(
  draft: DraftAnswers,
  fresh: Submission,
  continuing: ReadonlySet<string> = noEditableQuestions,
): DraftAnswers {
  const local = new Map<string, Answer>();
  const kept = new Map<string, Answer>();
  for (const block of fresh.blocks.filter(isQuestion)) {
    const saved = fresh.answers.get(block.id) ?? emptyAnswer;
    const previous = draft.kept.get(block.id);
    if (previous !== undefined && !sameAnswer(block, previous, saved)) kept.set(block.id, previous);
    const mine = draft.local.get(block.id);
    if (mine === undefined) continue;
    if (continuing.has(block.id)) local.set(block.id, mine);
    else if (!sameAnswer(block, mine, saved)) kept.set(block.id, mine);
  }
  return { local, kept };
}

function withEntry(map: ReadonlyMap<string, Answer>, key: string, value: Answer): ReadonlyMap<string, Answer> {
  const next = new Map(map);
  next.set(key, value);
  return next;
}

function withoutEntry(map: ReadonlyMap<string, Answer>, key: string): ReadonlyMap<string, Answer> {
  const next = new Map(map);
  next.delete(key);
  return next;
}

function answerText(block: QuestionBlock, answer: Answer): string {
  switch (block.type) {
    case 'single_choice':
    case 'multiple_choice':
      return block.options
        .filter((option) => answer.optionIds.includes(option.id))
        .map((option) => option.text)
        .join(', ');
    case 'file':
      return answer.text || answer.files.map((file) => file.filename).join(', ');
    case 'matching':
    case 'ordering':
    case 'cloze':
    case 'table':
      return answer.parts?.join(' · ') ?? '';
    case 'short_text':
    case 'short_number':
    case 'long_text':
      return answer.text;
  }
}

function PageNotice({
  message,
  whenFocusIsLost = false,
  onShown,
}: {
  readonly message: string;
  readonly whenFocusIsLost?: boolean;
  readonly onShown?: (notice: HTMLElement) => void;
}): ReactElement {
  const notice = useRef<HTMLParagraphElement>(null);
  const onShownValue = useRef(onShown);
  useEffect(() => {
    const element = notice.current;
    if (element === null) {
      return;
    }
    onShownValue.current?.(element);
    if (!whenFocusIsLost || focusIsLost()) {
      element.focus();
    }
  }, [whenFocusIsLost]);
  return (
    <p ref={notice} role="status" tabIndex={-1} className="text-text outline-none">
      {message}
    </p>
  );
}

function ConflictBanner({
  busy,
  failure,
  onLoad,
  onShown,
}: {
  readonly busy: boolean;
  readonly failure: ApiError | null;
  readonly onLoad: () => void;
  readonly onShown: (banner: HTMLElement) => void;
}): ReactElement {
  const { t } = useTranslation();
  const banner = useRef<HTMLDivElement>(null);
  const onShownValue = useRef(onShown);
  useEffect(() => {
    const element = banner.current;
    if (element !== null) {
      onShownValue.current(element);
      element.focus();
    }
  }, []);
  return (
    <div
      ref={banner}
      role="alert"
      tabIndex={-1}
      className="flex flex-col items-start gap-3 rounded-md border border-warning p-4 outline-none"
    >
      <p className="text-strong">{t('assignment.conflict.banner')}</p>
      {failure === null ? null : <p className="text-danger">{errorMessage(t, failure, null)}</p>}
      <button
        type="button"
        aria-disabled={busy}
        aria-busy={busy}
        onClick={() => {
          if (!busy) {
            onLoad();
          }
        }}
        className={quietButtonClass}
      >
        {t('assignment.conflict.load')}
      </button>
    </div>
  );
}

function SubmitDialog({
  open,
  busy,
  unanswered,
  failure,
  retryAfter,
  returnFocus,
  onConfirm,
  onClose,
}: {
  readonly open: boolean;
  readonly busy: boolean;
  readonly unanswered: readonly number[];
  readonly failure: ApiError | null;
  readonly retryAfter: number | null;
  readonly returnFocus: RefObject<HTMLElement | null>;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const titleId = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <ModalDialog
      open={open}
      busy={busy}
      labelledBy={titleId}
      returnFocus={returnFocus}
      initialFocus={cancel}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4">
        <h2 id={titleId} className="text-heading">
          {t('assignment.submit.title')}
        </h2>
        {unanswered.length > 0 ? (
          <div className="flex flex-col gap-1">
            <p>{t('assignment.submit.unanswered')}</p>
            <ul className="list-disc ps-5">
              {unanswered.map((number) => (
                <li key={number}>{t('assignment.question', { number })}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <p className="text-text-muted">{t('assignment.submit.warning')}</p>
        {failure === null ? null : <FormAlert>{errorMessage(t, failure, retryAfter)}</FormAlert>}
        <FormActions>
          <button
            type="button"
            aria-disabled={busy}
            aria-busy={busy}
            onClick={() => {
              if (!busy) {
                onConfirm();
              }
            }}
            className={primaryButtonClass}
          >
            {t('assignment.submit.confirm')}
          </button>
          <button
            ref={cancel}
            type="button"
            aria-disabled={busy}
            onClick={() => {
              if (!busy) {
                onClose();
              }
            }}
            className={quietButtonClass}
          >
            {t('assignment.submit.cancel')}
          </button>
        </FormActions>
      </div>
    </ModalDialog>
  );
}

function AssignmentForm({
  submission,
  notice,
  onNotice,
  gone,
  refetchError,
}: {
  readonly submission: Submission;
  readonly gone: boolean;
  readonly refetchError: boolean;
  readonly notice: { readonly kind: NoticeKind; readonly count: number } | null;
  readonly onNotice: (kind: NoticeKind | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const session = useSession();
  const [sessionEpoch] = useState(() => session.currentEpoch());
  useFileDropGuard();
  const scheduler = useScheduler();
  const me = useSignedInAccount();
  const now = useNow();
  const key = submissionKey(submission.id);
  const [{ local, kept }, setDraft] = useState(emptyDraft);
  if (gone && (local.size > 0 || kept.size > 0)) setDraft(emptyDraft());
  const [invalid, setInvalid] = useState<ReadonlyMap<string, ApiError>>(new Map());
  const [fileRefusals, setFileRefusals] = useState<ReadonlyMap<string, FileRefusal>>(new Map());
  const [pageRefusal, setPageRefusal] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadFailure, setLoadFailure] = useState<ApiError | null>(null);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [submitFailure, setSubmitFailure] = useState<ApiError | null>(null);
  const [submitRetryAfter, setSubmitRetryAfter] = useState<number | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [uploading, setUploading] = useState<ReadonlySet<string>>(new Set());
  const [heldUploads, setHeldUploads] = useState<ReadonlyMap<string, Answer>>(new Map());
  if (gone && heldUploads.size > 0) setHeldUploads(new Map());
  const uploadingChanged = useCallback((question: string, busy: boolean): void => {
    if (!busy) {
      setHeldUploads((previous) => (previous.has(question) ? withoutEntry(previous, question) : previous));
    }
    setUploading((previous) => {
      if (previous.has(question) === busy) {
        return previous;
      }
      const next = new Set(previous);
      if (busy) {
        next.add(question);
      } else {
        next.delete(question);
      }
      return next;
    });
  }, []);
  const submitButton = useRef<HTMLButtonElement>(null);
  const dialogReturn = useRef<HTMLElement | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ readonly target: FocusTarget; readonly count: number } | null>(
    null,
  );
  const requestFocus = useCallback((target: FocusTarget): void => {
    setFocusRequest((previous) => ({ target, count: (previous?.count ?? 0) + 1 }));
  }, []);
  const handledFocus = useRef(0);
  const focusedRecovery = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (gone || focusRequest === null || handledFocus.current === focusRequest.count) {
      return;
    }
    const target = focusRequest.target;
    if (target.kind === 'useOrHeading' && (refetchError || submission.version < target.version)) return;
    handledFocus.current = focusRequest.count;
    const use = document.querySelector<HTMLElement>('[data-use-answer]:enabled');
    switch (target.kind) {
      case 'useOrHeading':
        (use ?? document.querySelector<HTMLElement>('main h1'))?.focus();
        return;
      case 'useOrField':
        (use ?? firstFieldOf(target.question))?.focus();
        return;
      case 'field':
        firstFieldOf(target.question)?.focus();
    }
  }, [focusRequest, submission.version, gone, refetchError]);
  useEffect(() => {
    const previous = focusedRecovery.current;
    if (previous === null || previous.isConnected) return;
    focusedRecovery.current = null;
    if (!gone && focusIsLost()) {
      document.querySelector<HTMLElement>('[data-use-answer]:enabled')?.focus();
      if (focusIsLost()) document.querySelector<HTMLElement>('main h1')?.focus();
    }
  });
  const failedAddresses = useRef(new Set<string>());

  const allowed = gone ? noEditableQuestions : editableQuestions(submission);
  const frozen = [...local.keys()].filter((id) => !allowed.has(id));
  if (!gone && frozen.length > 0) setDraft(reconcileDraft({ local, kept }, submission, allowed));
  const displayed = useMemo((): ReadonlyMap<string, Answer> => {
    const answers = new Map(submission.answers);
    for (const [question, answer] of local) {
      if (allowed.has(question)) answers.set(question, answer);
    }
    return answers;
  }, [submission.answers, local, allowed]);
  const duringReload = useRef(new Set<string>());
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return (): void => {
      mounted.current = false;
    };
  }, []);
  const displayedValue = useRef(displayed);
  const submissionValue = useRef(submission);
  useLayoutEffect(() => {
    displayedValue.current = displayed;
    submissionValue.current = submission;
  }, [displayed, submission]);

  const questions = useMemo(() => submission.blocks.filter(isQuestion), [submission.blocks]);
  const numbers = useMemo(() => questionNumbers(submission.blocks), [submission.blocks]);

  const reload = useCallback(async (): Promise<Submission> => {
    const fresh = await queryClient.query({
      queryKey: key,
      queryFn: ({ signal }) => fetchSubmission(client, submission.id, signal),
      staleTime: 0,
      retry: false,
    });
    return fresh;
  }, [queryClient, key, client, submission.id]);

  const [autosave] = useState(
    () =>
      new AnswerAutosave({
        scheduler,
        version: submission.version,
        newSaveId: (): string => crypto.randomUUID(),
        collect: (ids): readonly SentAnswer[] =>
          submissionValue.current.blocks
            .filter(isQuestion)
            .filter((block) => ids.includes(block.id))
            .map((block) => ({ block, answer: displayedValue.current.get(block.id) ?? emptyAnswer })),
        send: (request): Promise<SaveOutcome> => {
          const latest = queryClient.getQueryData<Submission>(key) ?? submissionValue.current;
          const writable = editableQuestions(latest);
          if (request.answers.some(({ block }) => !writable.has(block.id))) {
            return Promise.resolve<SaveOutcome>({ kind: 'changed' });
          }
          return saveAnswers(client, submission.id, request);
        },
        onSaved: (saved, sent): void => {
          void queryClient.cancelQueries({ queryKey: key });
          queryClient.setQueryData(key, saved);
          setPageRefusal(null);
          setDraft((previous) => {
            let next = previous.local;
            for (const entry of sent) {
              const current = next.get(entry.block.id);
              if (current !== undefined && sameAnswer(entry.block, current, entry.answer)) {
                next = withoutEntry(next, entry.block.id);
              }
            }
            return { ...previous, local: next };
          });
        },
        onSavedAfterLeaving: (saved): void => {
          if (session.currentEpoch() !== sessionEpoch) {
            return;
          }
          queryClient.setQueryData<Submission>(key, (cached) =>
            cached === undefined || cached.version < saved.version ? saved : cached,
          );
        },
        onRefused: (refusal: Refusal, sent): void => {
          refusalHandler.current(refusal, sent);
        },
      }),
  );
  const status = useSyncExternalStore(autosave.subscribe, autosave.snapshot);
  const refusalHandler = useRef<(refusal: Refusal, sent: readonly SentAnswer[]) => void>(() => undefined);
  useEffect(() => {
    refusalHandler.current = handleRefusal;
  });

  function refuseFiles(sent: readonly SentAnswer[], reason: FileRefusalReason): void {
    const files = sent.filter(({ block, answer }) => {
      const current = displayedValue.current.get(block.id);
      return block.type === 'file' && answer.text === '' && current !== undefined && sameAnswer(block, current, answer);
    });
    setDraft((previous) => {
      let next = previous.local;
      for (const entry of files) {
        const current = next.get(entry.block.id);
        if (current !== undefined && sameAnswer(entry.block, current, entry.answer)) {
          next = withoutEntry(next, entry.block.id);
        }
      }
      return { ...previous, local: next };
    });
    autosave.forget(files.map((entry) => entry.block.id));
    setFileRefusals((previous) => {
      const next = new Map(previous);
      for (const entry of files) {
        next.set(entry.block.id, { reason, count: (previous.get(entry.block.id)?.count ?? 0) + 1 });
      }
      return next;
    });
  }

  function handleRefusal(refusal: Refusal, sent: readonly SentAnswer[]): void {
    switch (refusal.kind) {
      case 'changed': {
        autosave.stop();
        const before = submissionValue.current;
        const pending = new Map<string, Answer>();
        for (const id of uploading) pending.set(id, displayedValue.current.get(id) ?? emptyAnswer);
        setHeldUploads(pending);
        setInvalid(new Map());
        onNotice('changed');
        void reload().then(
          (fresh) => {
            if (!mounted.current || session.currentEpoch() !== sessionEpoch || accessLost.current) return;
            autosave.reloaded(fresh.version);
            const writable = editableQuestions(fresh);
            const continuing = new Set<string>();
            for (const id of new Set([...uploading, ...duringReload.current])) {
              const block = fresh.blocks.find((item) => item.id === id);
              const original = before.answers.get(id) ?? emptyAnswer;
              const latest = fresh.answers.get(id) ?? emptyAnswer;
              if (block && isQuestion(block) && writable.has(id) && sameAnswer(block, original, latest)) {
                continuing.add(id);
                if (duringReload.current.has(id)) autosave.changed(id);
              }
            }
            setDraft((previous) => reconcileDraft(previous, fresh, continuing));
            setHeldUploads((previous) => {
              const next = new Map(previous);
              for (const id of continuing) next.delete(id);
              return next;
            });
            duringReload.current.clear();
          },
          (error: unknown) => {
            duringReload.current.clear();
            if (!mounted.current || session.currentEpoch() !== sessionEpoch || accessLost.current) return;
            if (asApiError(error).status === 404) {
              autosave.drop();
              setDraft(emptyDraft());
              return;
            }
            const lastKnown = submissionValue.current;
            setDraft((previous) => reconcileDraft(previous, lastKnown));
            autosave.reloaded(submissionValue.current.version);
            void queryClient.invalidateQueries({ queryKey: key });
          },
        );
        return;
      }
      case 'gone':
        refuseFiles(sent, 'unavailable');
        void queryClient.invalidateQueries({ queryKey: key });
        return;
      case 'invalid': {
        const problems = new Map<string, ApiError>();
        for (const question of refusal.questions) {
          problems.set(question, refusal.error);
        }
        setInvalid(problems);
        setPageRefusal(problems.size === 0 ? refusal.error : null);
        const first = questions.find((block) => problems.has(block.id));
        if (first !== undefined) {
          requestFocus({ kind: 'field', question: first.id });
        }
        return;
      }
      case 'storageFull':
        refuseFiles(sent, 'storageFull');
    }
  }

  useLayoutEffect(() => {
    if (gone || !autosave.unsaved) return;
    const locked = questions.filter((block) => !allowed.has(block.id)).map((block) => block.id);
    if (locked.length > 0) autosave.forget(locked);
  }, [allowed, autosave, gone, questions]);

  useEffect(() => {
    autosave.adopt(submission.version);
  }, [autosave, submission.version]);

  useEffect(() => {
    autosave.resume();
    return (): void => {
      autosave.leave();
    };
  }, [autosave]);

  const accessLost = useRef(false);
  useLayoutEffect(() => {
    if (gone) {
      accessLost.current = true;
      duringReload.current.clear();
      autosave.drop();
    } else if (accessLost.current && !refetchError) {
      accessLost.current = false;
      autosave.reloaded(submission.version);
    }
  }, [autosave, gone, refetchError, submission.version]);

  useEffect(() => {
    const expiry = earliestExpiry(submission);
    if (expiry === null) {
      return undefined;
    }
    const wait = Math.max(minimumRefetchMilliseconds, expiry - expiryMarginMilliseconds - scheduler.wallClock());
    return scheduler.schedule(wait, () => {
      void queryClient.invalidateQueries({ queryKey: key });
    });
  }, [submission, scheduler, queryClient, key]);

  function change(block: QuestionBlock, answer: Answer, restoring = false): void {
    if (accessLost.current) return;
    setDraft((previous) => ({
      local: withEntry(previous.local, block.id, answer),
      kept: restoring ? withoutEntry(previous.kept, block.id) : previous.kept,
    }));
    setFileRefusals((previous) => {
      if (!previous.has(block.id)) {
        return previous;
      }
      const next = new Map(previous);
      next.delete(block.id);
      return next;
    });
    setInvalid((previous) => {
      if (!previous.has(block.id)) {
        return previous;
      }
      const next = new Map(previous);
      next.delete(block.id);
      return next;
    });
    displayedValue.current = withEntry(displayedValue.current, block.id, answer);
    if (autosave.snapshot().kind === 'stopped') duringReload.current.add(block.id);
    else autosave.changed(block.id);
  }

  async function loadLatest(): Promise<void> {
    setLoading(true);
    setLoadFailure(null);
    try {
      const fresh = await reload();
      setDraft((previous) => reconcileDraft(previous, fresh));
      autosave.reloaded(fresh.version);
      requestFocus({ kind: 'useOrHeading', version: fresh.version });
    } catch (thrown: unknown) {
      setLoadFailure(asApiError(thrown));
    } finally {
      setLoading(false);
    }
  }

  async function openSubmit(): Promise<void> {
    if (preparing) {
      return;
    }
    setPreparing(true);
    const clean = await autosave.flush();
    setPreparing(false);
    if (clean) {
      setSubmitFailure(null);
      dialogReturn.current = submitButton.current;
      setSubmitOpen(true);
    }
  }

  async function confirmSubmit(): Promise<void> {
    setSubmitBusy(true);
    setSubmitFailure(null);
    const outcome = await submitWork(client, submission.id, autosave.currentVersion);
    setSubmitBusy(false);
    switch (outcome.kind) {
      case 'submitted':
        queryClient.setQueryData(key, outcome.submission);
        setDraft(emptyDraft());
        autosave.reloaded(outcome.submission.version);
        setSubmitOpen(false);
        onNotice('submitted');
        void queryClient.invalidateQueries({ queryKey: assignmentsKey });
        return;
      case 'conflict':
        setSubmitOpen(false);
        autosave.conflicted();
        return;
      case 'changed':
        setSubmitOpen(false);
        handleRefusal({ kind: 'changed' }, []);
        return;
      case 'gone':
        setSubmitOpen(false);
        void queryClient.invalidateQueries({ queryKey: key });
        return;
      case 'failed':
        setSubmitFailure(outcome.error);
        setSubmitRetryAfter(outcome.retryAfterSeconds);
    }
  }

  const waitingForChange = status.kind === 'stopped' || (notice?.kind === 'changed' && refetchError);
  const editable = waitingForChange ? noEditableQuestions : allowed;
  const writable = !waitingForChange && isWritable(submission);
  const total = questions.length;
  const answeredCount = questions.filter((block) => answered(block, displayed.get(block.id))).length;
  const unanswered = questions
    .filter((block) => !answered(block, displayed.get(block.id)))
    .map((block) => numbers.get(block.id) ?? 0);
  const deadlinePassed =
    (submission.status === 'not_started' || submission.status === 'draft') &&
    submission.deadlineAt !== null &&
    Date.parse(submission.deadlineAt) <= now;

  function below(block: QuestionBlock): ReactNode {
    const fileRefusal = fileRefusals.get(block.id);
    const problem = invalid.get(block.id);
    const canRestore = editable.has(block.id) && !refetchError;
    const candidate = kept.get(block.id);
    const mine =
      candidate !== undefined && !sameAnswer(block, candidate, submission.answers.get(block.id) ?? emptyAnswer)
        ? candidate
        : undefined;
    const revealed = submission.revealed?.get(block.id);
    const reviewItem = submission.review?.items.get(block.id);
    return (
      <>
        {revealed === undefined ? null : <RevealedPart block={block} revealed={revealed} />}
        {reviewItem === undefined ? null : (
          <QuestionReview
            item={reviewItem}
            highlighted={submission.status === 'returned'}
            origin={window.location.origin}
          />
        )}
        {fileRefusal === undefined ? null : (
          <FormAlert key={fileRefusal.count}>{t(`assignment.files.${fileRefusal.reason}`)}</FormAlert>
        )}
        {problem === undefined ? null : (
          <p className="text-small text-danger">{t(`fieldErrors.${problem.fields[0]?.code ?? 'invalid'}`)}</p>
        )}
        {mine === undefined ? null : (
          <div className="flex flex-col items-start gap-1 rounded-md bg-hover p-3">
            <p dir="auto" className="break-words">
              {t('assignment.conflict.kept', { answer: answerText(block, mine) })}
            </p>
            {canRestore ? (
              <AnswerRecovery
                block={block}
                current={displayed.get(block.id) ?? emptyAnswer}
                mine={mine}
                uploading={uploading.has(block.id)}
                onFocus={(button) => {
                  focusedRecovery.current = button;
                }}
                onRestore={() => {
                  const current = queryClient.getQueryState<Submission>(key);
                  if (
                    uploading.has(block.id) ||
                    autosave.snapshot().kind === 'stopped' ||
                    current?.data === undefined ||
                    current.status === 'error' ||
                    current.data.version !== submission.version ||
                    !editableQuestions(current.data).has(block.id)
                  ) {
                    return;
                  }
                  change(block, mine, true);
                  requestFocus({ kind: 'useOrField', question: block.id });
                }}
              />
            ) : null}
          </div>
        )}
      </>
    );
  }

  const answering: Answering = {
    answers: displayed,
    uploading,
    editable,
    invalid: new Set(invalid.keys()),
    onChange: change,
    below,
    correctOptions: (block) => new Set(submission.revealed?.get(block.id)?.correctOptionIds ?? []),
    fileControl: (block, answer) => (
      <AnswerFiles
        submissionId={submission.id}
        block={block}
        files={(heldUploads.get(block.id) ?? answer).files}
        editable={editable.has(block.id) && !heldUploads.has(block.id)}
        confirmed={me.email_verified}
        onChange={(files) => {
          if (accessLost.current || session.currentEpoch() !== sessionEpoch) return;
          const next = { ...emptyAnswer, files };
          if (heldUploads.has(block.id)) {
            setHeldUploads((previous) => (previous.has(block.id) ? withEntry(previous, block.id, next) : previous));
            if (autosave.snapshot().kind !== 'stopped') {
              setDraft((previous) => ({ ...previous, kept: withEntry(previous.kept, block.id, next) }));
              return;
            }
          }
          change(block, next);
        }}
        onUploading={(busy) => {
          uploadingChanged(block.id, busy);
        }}
      />
    ),
  };

  if (gone) {
    return <></>;
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <TutorName name={submission.tutor.name} colour={submission.tutor.colour} />
        <span className="text-small">
          <DeadlineHint deadline={submission.deadlineAt} now={now} />
        </span>
        <StateLabel status={submission.status} deadline={submission.deadlineAt} late={submission.late} now={now} />
      </div>
      {submission.issuedBeforeReclaim ? <ReclaimCue /> : null}
      {notice === null ? null : (
        <PageNotice
          key={notice.count}
          message={notice.kind === 'changed' ? t('assignment.changed') : t('assignment.submit.done')}
          onShown={(element) => {
            dialogReturn.current = element;
          }}
        />
      )}
      {submission.status === 'closed' ? <p>{t('assignment.closed')}</p> : null}
      {status.kind === 'conflict' ? (
        <ConflictBanner
          busy={loading}
          failure={loadFailure}
          onLoad={() => {
            void loadLatest();
          }}
          onShown={(element) => {
            dialogReturn.current = element;
          }}
        />
      ) : null}
      {submission.status === 'returned' ? (
        <p className="rounded-md border border-warning p-4 text-strong">{t('assignment.returnedBanner')}</p>
      ) : null}
      {submission.review === null || submission.review.feedback === '' ? null : (
        <OverallFeedback feedback={submission.review.feedback} />
      )}
      {writable ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-small">{t('assignment.progress', { answered: answeredCount, total })}</p>
          <SaveStatus
            status={status}
            onRetry={() => {
              autosave.retryNow();
            }}
          />
        </div>
      ) : null}
      {pageRefusal === null ? null : <FormAlert>{errorMessage(t, pageRefusal, null)}</FormAlert>}
      <StudentBlocks
        assignment={{ title: submission.title, blocks: submission.blocks }}
        origin={window.location.origin}
        answering={answering}
        showTitle={false}
        onAddressFailed={(address) => {
          if (!failedAddresses.current.has(address)) {
            failedAddresses.current.add(address);
            void queryClient.invalidateQueries({ queryKey: key });
          }
        }}
      />
      {writable ? (
        <div className="flex flex-col items-start gap-3 border-t border-border pt-4 max-tablet:items-stretch">
          {deadlinePassed ? <p>{t('assignment.deadlinePassed')}</p> : null}
          <button
            ref={submitButton}
            type="button"
            aria-disabled={preparing || status.kind === 'conflict' || uploading.size > 0}
            aria-busy={preparing || uploading.size > 0}
            onClick={() => {
              if (status.kind !== 'conflict' && uploading.size === 0) {
                void openSubmit();
              }
            }}
            className={primaryButtonClass}
          >
            {submission.status === 'returned' ? t('assignment.submit.again') : t('assignment.submit.action')}
          </button>
        </div>
      ) : null}
      <SubmitDialog
        open={submitOpen}
        busy={submitBusy}
        unanswered={unanswered}
        failure={submitFailure}
        retryAfter={submitRetryAfter}
        returnFocus={dialogReturn}
        onConfirm={() => {
          void confirmSubmit();
        }}
        onClose={() => {
          setSubmitOpen(false);
        }}
      />
    </>
  );
}

function AssignmentContent({ submissionId }: { readonly submissionId: string }): ReactElement {
  const account = useSignedInAccount();
  const { t } = useTranslation();
  const client = useApiClient();
  const [notice, setNotice] = useState<{ readonly kind: NoticeKind; readonly count: number } | null>(null);
  const query = useQuery({
    queryKey: submissionKey(submissionId),
    queryFn: ({ signal }) => fetchSubmission(client, submissionId, signal),
    retry: false,
  });
  const queryError = query.isError ? asApiError(query.error) : null;
  const gone = queryError?.status === 404 && query.data !== undefined;
  const notFound = queryError?.status === 404 && query.data === undefined;
  const refetchError = queryError !== null && queryError.status !== 404 && query.data !== undefined;
  const submission = gone || notFound ? undefined : query.data;
  useSeenMarker(submission);

  if (notFound) {
    return (
      <Page width="reading" title="page.notFound" focusTitle>
        <NotFoundContent />
      </Page>
    );
  }

  const form =
    query.data === undefined ? null : (
      <AssignmentForm
        submission={query.data}
        gone={gone}
        refetchError={refetchError}
        notice={notice}
        onNotice={(kind) => {
          setNotice((previous) => (kind === null ? null : { kind, count: (previous?.count ?? 0) + 1 }));
        }}
      />
    );

  function body(): ReactElement {
    if (gone) {
      return (
        <>
          {form}
          <PageNotice message={t('assignment.gone')} whenFocusIsLost />
        </>
      );
    }
    if (submission === undefined) {
      return query.isError ? (
        <LoadFailed
          error={asApiError(query.error)}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : (
        <DelayedLoading />
      );
    }
    return <>{form}</>;
  }

  return (
    <Page
      width="reading"
      {...(submission === undefined ? {} : { headingText: submission.title, headingDir: 'auto' as const })}
      back={<BackButton to="/homework" label={t('assignment.list.back')} />}
    >
      {refetchError ? (
        <RefetchFailed
          error={asApiError(query.error)}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : null}
      {account.email_verified && submission && !gone && <StudentHomeworkLinks submission={submissionId} />}
      {body()}
    </Page>
  );
}

export function AssignmentPage(): ReactElement {
  const { submissionId = '' } = useParams();
  const texts = useFeatureTexts('assignment', assignmentTextLoaders);
  const me = useSignedInAccount();
  if (!texts.ready) {
    return <TextsLoadingPage texts={texts} width="reading" />;
  }
  return <AssignmentContent key={`${me.id}:${submissionId}`} submissionId={submissionId} />;
}
