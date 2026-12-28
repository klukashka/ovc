import { FakeChatServer } from './fakeChat.ts';
import { type FakeGroupSeed, FakeGroupServer, type GroupCandidate } from './fakeGroups.ts';
import { type FakeLibrarySeed, FakeLibraryServer, type SeededFakeLibrary, whiteboardsPath } from './fakeLibrary.ts';
import {
  type PublishedLesson,
  type FeedbackSeenRequest,
  FakeSubmissionServer,
  type FieldProblem,
  fakeRefusal,
} from './fakeSubmissions.ts';

import type { components } from './schema.ts';
import type { LockManagerLike, Me, Scheduler } from './session.ts';
import type { AuthTransport, UploadTransfer } from './transport.ts';

const accessTokenSeconds = 900;

interface FakeAccount {
  readonly me: Me;
  readonly password: string;
  blocked: boolean;
}

interface FakeSession {
  readonly id: number;
  readonly accountId: string;
  generation: number;
  revoked: boolean;
}

interface FakeLesson {
  readonly detail: LessonDetail;
  readonly members: readonly string[];
}

interface FakeLessonRefusal {
  readonly status: number;
  readonly code: string;
  readonly retryAfterSeconds: number | null;
}

interface FakeAccessToken {
  readonly sessionId: number;
  readonly issuedAt: number;
}

interface RefreshCookie {
  readonly sessionId: number;
  readonly generation: number;
}

type StudentCard = components['schemas']['StudentCard'];
type EmailGroup = components['schemas']['EmailPreference']['group'];
type EmailPreference = components['schemas']['EmailPreference'];
type CalendarItem = components['schemas']['CalendarItem'];
type LessonDetail = components['schemas']['LessonDetail'];
type Notification = Omit<components['schemas']['TutorRecentUpdate'], 'event'> & {
  readonly event:
    components['schemas']['TutorRecentUpdate']['event'] | components['schemas']['StudentRecentUpdate']['event'];
};
type StudentCardSummary = components['schemas']['StudentCardSummary'];
type IssueItem = components['schemas']['IssueItem'];
type MyTutor = components['schemas']['MyTutor'];
type ReviewQueueItem = components['schemas']['ReviewQueueItem'];
type StudentAssignmentItem = components['schemas']['StudentAssignmentItem'];
type StudentHome = components['schemas']['StudentHome'];
type StudentHomeTutor = components['schemas']['StudentHomeTutor'];
type TutorCode = components['schemas']['TutorCode'];
type TutorHome = components['schemas']['TutorHome'];
type TutorJoinRequest = components['schemas']['TutorJoinRequest'];
type TutorSettings = components['schemas']['TutorSettings'];
type Export = components['schemas']['Export'];
type CurrentExport = components['schemas']['CurrentExport'];
type CurrentTutor = MyTutor & { readonly state: 'active' | 'provisional' };

interface HomeFilter {
  readonly relationshipId: string | null;
}

const cardPathPrefix = '/api/v1/students/';
const calendarPath = '/api/v1/calendar';
const issuesPath = '/api/v1/issues';
const templatePathPrefix = '/api/v1/library/templates/';
const studentBalancesPath = '/api/v1/me/finance/tutors';
const financeLessonPrefix = '/api/v1/finance/lessons/';
const lessonPathPrefix = '/api/v1/lessons/';
const joinRequestsPath = '/api/v1/join-requests';
const tutorSettingsPath = '/api/v1/tutor/settings';
const tutorCodePath = '/api/v1/tutor/code';
const homePath = '/api/v1/home';
const submissionPathPrefix = '/api/v1/submissions/';
const invitationPathPrefix = '/api/v1/invitations/';
const fakeTokenPrefix = 'fake-';
const emailPreferencesPath = '/api/v1/users/me/email-preferences';
const unsubscribePath = '/api/v1/unsubscribe';
const unsubscribePreviewPath = '/api/v1/unsubscribe/preview';

const emailGroupsOf: Readonly<Record<Me['role'], readonly EmailGroup[]>> = {
  tutor: ['lesson_reminders', 'submissions', 'message_digest', 'low_balance', 'payment_marks', 'morning_summary'],
  student: ['lesson_reminders', 'lesson_changes', 'homework', 'results', 'message_digest', 'low_balance'],
};

interface UnsubscribeGrant {
  readonly accountId: string;
  readonly group: EmailGroup;
}

function isEmailPreference(value: unknown): value is EmailPreference {
  return (
    typeof value === 'object' &&
    value !== null &&
    'group' in value &&
    typeof value.group === 'string' &&
    'enabled' in value &&
    typeof value.enabled === 'boolean'
  );
}

function requestedPreferences(body: unknown): EmailPreference[] | null {
  if (typeof body !== 'object' || body === null || !('groups' in body) || !Array.isArray(body.groups)) {
    return null;
  }
  const groups: unknown[] = body.groups;
  return groups.every(isEmailPreference) ? groups : null;
}

interface FakeCard {
  readonly tutorId: string;
  readonly card: StudentCard;
}

function matchesSearch(card: StudentCard, search: string): boolean {
  return card.display_name.toLowerCase().includes(search) || (card.email?.toLowerCase().includes(search) ?? false);
}

function fakeCard(id: string, displayName: string): StudentCard {
  return {
    id,
    state: 'invited',
    display_name: displayName,
    email: null,
    email_erased: false,
    account: null,
    groups: [],
    notes: '',
    invitation: {
      url: `https://ovc.example/invite/${fakeTokenPrefix}${id}`,
      expires_at: '2026-11-07T15:00:00Z',
      status: 'open',
    },
    linked_at: null,
    ended_at: null,
    ended_by: null,
    created_at: '2026-10-24T15:00:00Z',
  };
}

export interface FakeAccountSeed {
  readonly avatarId?: string;
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly password: string;
  readonly role?: Me['role'];
  readonly state?: Me['state'];
  readonly bio?: string;
}

const homeworkUploadContexts: ReadonlySet<string> = new Set(['answer', 'corrected']);

const defaultPageLimit = 30;
const maximumPageLimit = 100;
const maximumStudentSearchLength = 254;
const cursorPrefix = 'fake-cursor-';
const supportedStudentListParameters: ReadonlySet<string> = new Set([
  'limit',
  'cursor',
  'state',
  'q',
  'summary',
  'open_work',
  'no_lesson',
]);
const studentListFlags = ['summary', 'open_work', 'no_lesson'] as const;
const studentListStates: Readonly<Record<string, ReadonlySet<StudentCard['state']>>> = {
  active: new Set(['active', 'provisional', 'reclaim_pending']),
  invited: new Set(['invited']),
  ended: new Set(['ended']),
  lessons: new Set(['invited', 'provisional', 'active']),
};
const homeListLimit = 50;
const homePanelLimit = 5;
const homeCountCap = 100;
const homeLookaheadDays = 63;
const hourMilliseconds = 60 * 60 * 1_000;
const homeDeadlineWindowMilliseconds = 72 * hourMilliseconds;
const homeWeekMilliseconds = 7 * 24 * hourMilliseconds;
const lessonEndGraceMilliseconds = 30 * 60_000;
const defaultTutorCode = 'K7M2-QX4P';
const defaultTutorSettings: TutorSettings = {
  file_quota_bytes: 1_073_741_824,
  file_usage_bytes: 0,
  onboarding_dismissed: false,
};
const todoStatuses: ReadonlySet<StudentAssignmentItem['status']> = new Set(['not_started', 'draft', 'returned']);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface KeysetPage<Item> {
  readonly items: Item[];
  readonly next_cursor: string | null;
}

const decimalDigits = /^\d+$/;

function decimalOrNull(text: string): number | null {
  return decimalDigits.test(text) ? Number(text) : null;
}

function pageOf<Item>(items: readonly Item[], query: URLSearchParams): KeysetPage<Item> | null {
  const limitText = query.get('limit');
  const limit = limitText === null ? defaultPageLimit : decimalOrNull(limitText);
  const cursor = query.get('cursor');
  const offset =
    cursor === null ? 0 : cursor.startsWith(cursorPrefix) ? decimalOrNull(cursor.slice(cursorPrefix.length)) : null;
  if (limit === null || offset === null || limit < 1 || limit > maximumPageLimit) {
    return null;
  }
  const end = offset + limit;
  return {
    items: items.slice(offset, end),
    next_cursor: end < items.length ? `${cursorPrefix}${String(end)}` : null,
  };
}

function zoneOffset(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instant));
  const part = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((candidate) => candidate.type === type)?.value ?? '0');
  const local = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'));
  return local - Math.floor(instant / 1_000) * 1_000;
}

function localDayStart(instant: number, timeZone: string, daysAhead: number): number {
  const local = new Date(instant + zoneOffset(instant, timeZone));
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + daysAhead);
  return midnight - zoneOffset(midnight - zoneOffset(instant, timeZone), timeZone);
}

function startsWithin(from: number, to: number): (item: CalendarItem) => boolean {
  return (item) => Date.parse(item.starts_at) >= from && Date.parse(item.starts_at) < to;
}

function byStart(items: readonly CalendarItem[]): CalendarItem[] {
  return [...items].sort(
    (left, right) => Date.parse(left.starts_at) - Date.parse(right.starts_at) || left.id.localeCompare(right.id),
  );
}

function instantOrLast(value: string | null): number {
  return value === null ? Number.POSITIVE_INFINITY : Date.parse(value);
}

function todoOrder(left: StudentAssignmentItem, right: StudentAssignmentItem): number {
  return (
    instantOrLast(left.deadline_at) - instantOrLast(right.deadline_at) ||
    Date.parse(left.issued_at) - Date.parse(right.issued_at) ||
    left.submission_id.localeCompare(right.submission_id)
  );
}

function checkedOrder(left: StudentAssignmentItem, right: StudentAssignmentItem): number {
  return (
    Date.parse(right.checked_at ?? '') - Date.parse(left.checked_at ?? '') ||
    right.submission_id.localeCompare(left.submission_id)
  );
}

function queueOrder(left: ReviewQueueItem, right: ReviewQueueItem): number {
  return (
    instantOrLast(left.first_submitted_at) - instantOrLast(right.first_submitted_at) ||
    left.submission_id.localeCompare(right.submission_id)
  );
}

function issueListItem(issue: IssueItem): IssueItem {
  const item: IssueItem = { ...issue };
  delete item.submission;
  return item;
}

function isCurrentTutor(tutor: MyTutor): tutor is CurrentTutor {
  return tutor.state === 'active' || tutor.state === 'provisional';
}

function homeTutor(tutor: CurrentTutor): StudentHomeTutor {
  return {
    relationship_id: tutor.relationship_id,
    state: tutor.state,
    name: tutor.tutor.name,
    avatar_id: tutor.tutor.avatar_id,
    colour: tutor.colour,
    subjects: [...tutor.tutor.subjects],
    channel_id: tutor.channel_id,
  };
}

function homeFilter(current: readonly CurrentTutor[], values: readonly string[]): HomeFilter | null {
  if (values.length === 0) {
    return { relationshipId: null };
  }
  const [value = ''] = values;
  if (values.length !== 1 || !uuidPattern.test(value)) {
    return null;
  }
  const found = current.find((tutor) => tutor.relationship_id.toLowerCase() === value.toLowerCase());
  return found === undefined ? null : { relationshipId: found.relationship_id };
}

function settingsPatchRefusal(text: string): Response | null {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return refusal(400, 'bad_request');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return fieldRefusal('body', 'invalid');
  }
  const flag: unknown = 'onboarding_dismissed' in body ? body.onboarding_dismissed : undefined;
  const problems: FieldProblem[] = Object.keys(body)
    .filter((key) => key !== 'onboarding_dismissed')
    .map(() => ({ path: 'body', code: 'unexpected_property' }));
  if (flag !== undefined && flag !== null && typeof flag !== 'boolean') {
    problems.unshift({ path: 'body.onboarding_dismissed', code: 'invalid' });
  }
  if (problems.length > 0) {
    return fakeRefusal(422, 'validation_failed', problems);
  }
  if (!('onboarding_dismissed' in body)) {
    return fieldRefusal('body.onboarding_dismissed', 'required');
  }
  return flag === true ? null : fieldRefusal('body.onboarding_dismissed', 'invalid');
}

function summaryOf(card: StudentCard, openAssignments: number): StudentCardSummary {
  return {
    id: card.id,
    state: card.state,
    display_name: card.display_name,
    email: card.email,
    email_erased: card.email_erased,
    account: card.account,
    groups: card.groups,
    linked_at: card.linked_at,
    ended_at: card.ended_at,
    ended_by: card.ended_by,
    created_at: card.created_at,
    next_lesson: null,
    open_assignments: openAssignments,
  };
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function refusal(status: number, code: string): Response {
  return json(status, { error: { code, message: code, request_id: 'fake-request' } });
}

function refusalRetryingAfter(status: number, code: string, seconds: number): Response {
  return new Response(JSON.stringify({ error: { code, message: code, request_id: 'fake-request' } }), {
    status,
    headers: { 'Content-Type': 'application/json', 'Retry-After': String(seconds) },
  });
}

function fieldRefusal(path: string, code: string): Response {
  return json(422, {
    error: {
      code: 'validation_failed',
      message: 'validation_failed',
      request_id: 'fake-request',
      fields: [{ path, code }],
    },
  });
}

const exportsPath = '/api/v1/exports';
const currentExportPath = '/api/v1/exports/current';
const exportDownloadPath = '/api/v1/exports/current/download';
const minuteMilliseconds = 60 * 1_000;
const recentUpdateWindowMilliseconds = 14 * 24 * 60 * minuteMilliseconds;
const recentUpdateLimit = 10;

function recentUpdateFields(row: Notification): Omit<Notification, 'event'> {
  return {
    id: row.id,
    created_at: row.created_at,
    label: row.label,
    label_deleted: row.label_deleted,
    label_kind: row.label_kind,
    colour: row.colour,
    link: row.link,
  };
}

const currentPasswordWindowMilliseconds = 15 * minuteMilliseconds;
const currentPasswordFailureLimit = 5;
const exportAddressMilliseconds = 5 * minuteMilliseconds;
const exportStartLimitMilliseconds = 24 * 60 * minuteMilliseconds;
const exportRetentionMilliseconds = 3 * exportStartLimitMilliseconds;
export const fakeStorageOrigin = 'https://storage.example';

interface FakeExport {
  readonly current: Export | null;
  readonly nextAllowedAt: string | null;
}

interface WrongPasswords {
  readonly window: number;
  readonly count: number;
}

function plannedRefusal(status: number, code: string, retryAfterSeconds: number | null): Response {
  return retryAfterSeconds === null ? refusal(status, code) : refusalRetryingAfter(status, code, retryAfterSeconds);
}

function fakeAudienceRefusal(method: string, path: string, caller: Me): Response | null {
  const tutorOnly =
    path === '/api/v1/students' ||
    path.startsWith(cardPathPrefix) ||
    path.startsWith(financeLessonPrefix) ||
    (path.startsWith(lessonPathPrefix) && path.endsWith('/private-note')) ||
    path === joinRequestsPath ||
    path === `${joinRequestsPath}/count` ||
    path.startsWith('/api/v1/groups') ||
    path.startsWith('/api/v1/library') ||
    path.startsWith('/api/v1/tutor/') ||
    path === issuesPath;
  const studentOnly = path === '/api/v1/tutors' || path === studentBalancesPath;
  if ((tutorOnly && caller.role !== 'tutor') || (studentOnly && caller.role !== 'student')) {
    return refusal(404, 'not_found');
  }
  const unverifiedOK =
    path === '/api/v1/users/me' ||
    path === '/api/v1/auth/logout' ||
    path === emailPreferencesPath ||
    path === tutorSettingsPath ||
    (path.startsWith(submissionPathPrefix) && caller.role === 'student') ||
    (method === 'GET' &&
      (path === calendarPath || path === '/api/v1/tutors' || path === homePath || path === tutorCodePath)) ||
    (path.startsWith('/api/v1/library') && path !== whiteboardsPath) ||
    (method === 'GET' &&
      (path === '/api/v1/channels' ||
        path === '/api/v1/channels/unread' ||
        /^\/api\/v1\/channels\/[^/]+(?:\/messages)?$/.test(path))) ||
    (method === 'POST' && /^\/api\/v1\/channels\/[^/]+\/(?:messages|messages\/search|read)$/.test(path)) ||
    ((method === 'PATCH' || method === 'DELETE') && /^\/api\/v1\/messages\/[^/]+$/.test(path)) ||
    ((method === 'PUT' || method === 'DELETE') && /^\/api\/v1\/messages\/[^/]+\/reaction$/.test(path));
  return caller.state === 'unverified' && !unverifiedOK ? refusal(403, 'email_not_verified') : null;
}

const calendarMaxRangeMilliseconds = (62 + 2) * 24 * 60 * 60 * 1_000;

async function nextTurn(): Promise<void> {
  await Promise.resolve();
}

export class SignalAwareRefreshBodies {
  private lastResponse: Response | null = null;
  private headerResume = (): void => undefined;
  private readonly headerGate: Promise<void>;
  private readonly cancellationFails: boolean;
  private readonly declaresLength: boolean;
  readonly headers: Promise<void>;
  readonly reading: Promise<void>;
  private markHeaders = (): void => undefined;
  private markReading = (): void => undefined;
  private resume = (): void => undefined;
  private readonly gate: Promise<void>;
  private failed = false;
  private readonly size: number | null;
  private active = 0;
  private completed = 0;
  private cancelled = 0;
  private aborted = 0;
  private readFailures = 0;

  constructor(
    options: {
      readonly hold?: boolean;
      readonly bytes?: number;
      readonly holdHeaders?: boolean;
      readonly cancellationFails?: boolean;
      readonly declaresLength?: boolean;
    } = {},
  ) {
    this.cancellationFails = options.cancellationFails ?? false;
    this.declaresLength = options.declaresLength ?? false;
    this.headerGate = new Promise((resolve) => {
      this.headerResume = resolve;
    });
    if (options.holdHeaders !== true) this.headerResume();
    this.size = options.bytes ?? null;
    if (this.size !== null && (!Number.isInteger(this.size) || this.size < 0 || this.size > 64 * 1024 + 1))
      throw new Error('fake_refresh_body_size_invalid');
    this.headers = new Promise((resolve) => {
      this.markHeaders = resolve;
    });
    this.reading = new Promise((resolve) => {
      this.markReading = resolve;
    });
    this.gate = new Promise((resolve) => {
      this.resume = resolve;
    });
    if (options.hold !== true) this.resume();
  }
  async dispose(): Promise<void> {
    this.releaseHeaders();
    this.release();
    if (this.lastResponse !== null && !this.lastResponse.bodyUsed) await this.lastResponse.body?.cancel();
  }
  releaseHeaders(): void {
    this.headerResume();
  }
  release(): void {
    this.resume();
  }
  fail(): void {
    this.failed = true;
    this.resume();
  }
  snapshot(): {
    readonly consumed: boolean;
    readonly active: number;
    readonly completed: number;
    readonly cancelled: number;
    readonly aborted: number;
    readonly readerLocked: boolean;
    readonly readFailures: number;
  } {
    return {
      consumed: this.lastResponse?.bodyUsed ?? false,
      active: this.active,
      completed: this.completed,
      cancelled: this.cancelled,
      aborted: this.aborted,
      readerLocked: this.lastResponse?.body?.locked ?? false,
      readFailures: this.readFailures,
    };
  }
  async response(original: Response, signal: AbortSignal): Promise<Response> {
    signal.throwIfAborted();
    if (original.body === null) {
      this.markHeaders();
      return original;
    }
    const content = this.size !== null ? new Uint8Array(this.size) : new Uint8Array(await original.arrayBuffer());
    signal.throwIfAborted();
    let offset = 0;
    let finished = false;
    let abort = (): void => undefined;
    const end = (): void => {
      if (!finished) {
        finished = true;
        this.active -= 1;
        signal.removeEventListener('abort', abort);
      }
    };
    this.active += 1;
    const body = new ReadableStream<Uint8Array>(
      {
        start: (controller): void => {
          abort = (): void => {
            if (!finished) {
              this.aborted += 1;
              end();
              this.resume();
              controller.error(new DOMException('fake refresh body aborted', 'AbortError'));
            }
          };
          signal.addEventListener('abort', abort, { once: true });
          if (signal.aborted) abort();
        },
        pull: async (controller): Promise<void> => {
          this.markReading();
          await this.gate;
          if (finished) return;
          if (this.failed) {
            this.readFailures += 1;
            end();
            controller.error(new Error('fake_refresh_body_read_failed'));
            return;
          }
          if (offset === content.byteLength) {
            this.completed += 1;
            end();
            controller.close();
            return;
          }
          const next = Math.min(offset + 4096, content.byteLength);
          controller.enqueue(content.subarray(offset, next));
          offset = next;
        },
        cancel: (): void => {
          this.cancelled += 1;
          end();
          this.resume();
          if (this.cancellationFails) throw new Error('fake_body_cancellation_failed');
        },
      },
      { highWaterMark: 0 },
    );
    const headers = new Headers(original.headers);
    if (this.declaresLength) headers.set('Content-Length', String(content.byteLength));
    const response = new Response(body, {
      status: original.status,
      statusText: original.statusText,
      headers,
    });
    this.lastResponse = response;
    this.markHeaders();
    await this.headerGate;
    return response;
  }
}

export class AccountResponseBodies {
  private pending: SignalAwareRefreshBodies | null = null;
  arm(body: SignalAwareRefreshBodies): void {
    if (this.pending !== null) throw new Error('account_body_already_armed');
    this.pending = body;
  }
  async response(original: Response, signal: AbortSignal): Promise<Response> {
    const body = this.pending;
    this.pending = null;
    return (body ?? new SignalAwareRefreshBodies()).response(original, signal);
  }
}

export class FakeAuthServer {
  private readonly accountBodies: AccountResponseBodies | null;
  private readonly refreshBodies: SignalAwareRefreshBodies | null;
  constructor(
    options: { readonly refreshBodies?: SignalAwareRefreshBodies; readonly accountBodies?: AccountResponseBodies } = {},
  ) {
    this.accountBodies = options.accountBodies ?? null;
    this.refreshBodies = options.refreshBodies ?? null;
  }
  readonly chat = new FakeChatServer();
  readonly submissions = new FakeSubmissionServer((studentId, submissionId) => {
    this.clearFeedbackNew(studentId, submissionId);
  });
  private readonly groups = new FakeGroupServer((tutorId, relationshipId) =>
    this.groupCandidate(tutorId, relationshipId),
  );
  private readonly library = new FakeLibraryServer();
  private readonly financeTutorIds = new Map<string, string>();
  private readonly tutors = new Map<string, components['schemas']['MyTutor'][]>();
  private readonly templateCounts = new Map<string, number>();
  private failingTemplateReads = 0;
  private readonly libraryUploadRefusals: Response[] = [];
  private readonly homeworkUploadRefusals: Response[] = [];
  private libraryUploads = 0;
  private readonly accounts = new Map<string, FakeAccount>();
  private readonly sessions = new Map<number, FakeSession>();
  private readonly tokens = new Map<string, FakeAccessToken>();
  private storedRefresh: RefreshCookie | null = null;
  private nowSeconds = 0;
  private readonly issueItems = new Map<string, components['schemas']['IssueItem'][]>();
  private readonly queueItems = new Map<string, ReviewQueueItem[]>();
  private readonly joinRequests = new Map<string, TutorJoinRequest[]>();
  private readonly tutorCodes = new Map<string, TutorCode>();
  private readonly assignments = new Map<string, StudentAssignmentItem[]>();
  private readonly lessonRelationships = new WeakMap<CalendarItem, string>();
  private readonly openAssignmentCounts = new Map<string, number>();
  private homeReadCount = 0;
  private readonly homeReadQueries: string[] = [];
  private failingHomeReads = 0;
  private homeReadGate: Promise<void> | null = null;
  private homeReadReceived: () => void = () => undefined;
  private readonly writtenSettings: string[] = [];
  private readonly settingsWriteRefusals: Response[] = [];
  private settingsWriteGate: Promise<void> | null = null;
  private settingsWriteReceived: () => void = () => undefined;
  private readonly lessonDetailReads = new Map<string, number>();
  private issued = 0;
  private refreshGate: Promise<void> | null = null;
  private refreshReceived: () => void = () => undefined;
  private grantedRefreshes = 0;
  private failingAccountChecks = 0;
  private failingAccountReads = 0;
  private failingSignOuts = 0;
  private failingRefreshes = 0;
  private lostRefreshes = 0;
  private accountReadGate: Promise<void> | null = null;
  private signOutGate: Promise<void> | null = null;
  private signOutReceived: () => void = () => undefined;
  private accountReadReceived: () => void = () => undefined;
  private joinRequestReadGate: Promise<void> | null = null;
  private joinRequestReadReceived: () => void = () => undefined;
  private failingJoinRequestReads = 0;
  private readonly notifications = new Map<string, Notification[]>();
  private failingCalendarReads = 0;
  private failingStudentListReads = 0;
  private studentListReadGate: Promise<void> | null = null;
  private studentListReadReceived: () => void = () => undefined;
  private studentListReadTotal = 0;
  private failingCardReads = 0;
  private failingCardWrites = 0;
  private cardWriteGate: Promise<void> | null = null;
  private cardWriteReceived: () => void = () => undefined;
  private readonly writtenCards: { readonly cardId: string; readonly body: string }[] = [];
  private refreshCount = 0;
  private signOutCount = 0;
  private reuse = false;
  private readonly sent: string[] = [];
  private accountWriteGate: Promise<void> | null = null;
  private accountWriteReceived: () => void = () => undefined;
  private readonly writtenAccounts: FakeAccountWrite[] = [];
  private answeredAccountWrites = 0;
  private readonly addresses: URL[] = [];
  private readonly calendarItems = new Map<string, CalendarItem[]>();
  private readonly tutorSettings = new Map<string, components['schemas']['TutorSettings']>();
  private readonly lessons = new Map<string, FakeLesson>();
  private lessonWriteGate: Promise<void> | null = null;
  private lessonWriteReceived: () => void = () => undefined;
  private refusedLessonWrite: FakeLessonRefusal | null = null;
  private roomGeneration = 0;
  private readonly embeddingRefused = new Set<string>();
  nextRoomAddress: string | null = null;
  private calendarReadGate: Promise<void> | null = null;
  private calendarReadReceived: () => void = () => undefined;
  private readonly cards = new Map<string, FakeCard>();
  private failingInvitationReads = 0;
  private failingPreferenceSaves = 0;
  private failingUnsubscribes = 0;
  private readonly emailPreferences = new Map<string, Map<EmailGroup, boolean>>();
  private readonly unsubscribeGrants = new Map<string, UnsubscribeGrant>();
  private readonly exportsHeld = new Map<string, FakeExport>();
  private readonly wrongCurrentPasswords = new Map<string, WrongPasswords>();
  private readonly exportRequestRefusals: Response[] = [];
  private readonly exportDownloadRefusals: Response[] = [];
  private readonly exportDeletionRefusals: Response[] = [];
  private failingExportReads = 0;
  private exportReadAnswerCount = 0;
  private nextExportReadHold: {
    readonly gate: Promise<void>;
    readonly received: () => void;
    readonly consumed: () => void;
  } | null = null;
  private exportReadCount = 0;
  private exportRequestCount = 0;
  private exportMintCount = 0;
  private exportIds = 0;

  get refreshes(): number {
    return this.refreshCount;
  }

  get signOuts(): number {
    return this.signOutCount;
  }

  get refreshesGranted(): number {
    return this.grantedRefreshes;
  }

  get reuseDetected(): boolean {
    return this.reuse;
  }

  get sentTokens(): readonly string[] {
    return this.sent;
  }

  get sentAddresses(): readonly URL[] {
    return this.addresses;
  }

  get accountWrites(): readonly FakeAccountWrite[] {
    return this.writtenAccounts;
  }

  get accountWritesAnswered(): number {
    return this.answeredAccountWrites;
  }

  pauseAccountWrites(): PausedReads {
    let resume = (): void => undefined;
    let notifyReceived = (): void => undefined;
    this.accountWriteGate = new Promise((resolve) => {
      resume = (): void => {
        this.accountWriteGate = null;
        this.accountWriteReceived = (): void => undefined;
        resolve();
      };
    });
    const received = new Promise<void>((resolve) => {
      notifyReceived = resolve;
    });
    this.accountWriteReceived = notifyReceived;
    return { resume, received };
  }

  get cardWrites(): readonly string[] {
    return this.writtenCards.map((write) => write.body);
  }

  cardWritesTo(cardId: string): readonly string[] {
    return this.writtenCards.filter((write) => write.cardId === cardId).map((write) => write.body);
  }

  addAccount(seed: FakeAccountSeed): void {
    this.accounts.set(seed.email, {
      password: seed.password,
      blocked: false,
      me: {
        id: seed.id,
        name: seed.name,
        email: seed.email,
        email_verified: (seed.state ?? 'active') === 'active',
        timezone: 'Europe/Moscow',
        avatar_id: seed.avatarId ?? null,
        reclaim_pending: false,
        web_push: null,
        role: seed.role ?? 'tutor',
        state: seed.state ?? 'active',
        language: 'ru',
        theme: 'system',
        ...(seed.bio === undefined ? {} : { bio: seed.bio }),
      },
    });
  }

  seedTutors(email: string, tutors: components['schemas']['MyTutor'][]): void {
    this.tutors.set(this.account(email).me.id, tutors);
    for (const tutor of tutors) {
      if (!this.financeTutorIds.has(tutor.relationship_id)) {
        const suffix = String(this.financeTutorIds.size + 1).padStart(12, '0');
        this.financeTutorIds.set(tutor.relationship_id, `00000000-0000-4000-b000-${suffix}`);
      }
    }
  }

  advance(seconds: number): void {
    this.nowSeconds += seconds;
  }

  pauseRefreshes(): PausedAnswers {
    let resume = (): void => undefined;
    let received = (): void => undefined;
    this.refreshGate = new Promise((resolve) => {
      resume = (): void => {
        this.refreshGate = null;
        resolve();
      };
    });
    const answered = new Promise<void>((resolve) => {
      received = resolve;
    });
    this.refreshReceived = received;
    return { resume, answered };
  }

  pauseSignOuts(): PausedAnswers {
    let resume = (): void => undefined;
    let received = (): void => undefined;
    this.signOutGate = new Promise((resolve) => {
      resume = (): void => {
        this.signOutGate = null;
        resolve();
      };
    });
    const answered = new Promise<void>((resolve) => {
      received = resolve;
    });
    this.signOutReceived = received;
    return { resume, answered };
  }

  pauseAccountReads(): PausedAnswers {
    let resume = (): void => undefined;
    let received = (): void => undefined;
    this.accountReadGate = new Promise((resolve) => {
      resume = (): void => {
        this.accountReadGate = null;
        resolve();
      };
    });
    const answered = new Promise<void>((resolve) => {
      received = resolve;
    });
    this.accountReadReceived = received;
    return { resume, answered };
  }

  pauseJoinRequestReads(): PausedAnswers {
    let resume = (): void => undefined;
    let received = (): void => undefined;
    this.joinRequestReadGate = new Promise((resolve) => {
      resume = (): void => {
        this.joinRequestReadGate = null;
        resolve();
      };
    });
    const answered = new Promise<void>((resolve) => {
      received = resolve;
    });
    this.joinRequestReadReceived = received;
    return { resume, answered };
  }

  setTutorSettings(email: string, settings: components['schemas']['TutorSettings']): void {
    this.tutorSettings.set(this.account(email).me.id, settings);
  }

  addCalendarItem(email: string, item: CalendarItem, relationshipId?: string): void {
    const accountId = this.account(email).me.id;
    this.calendarItems.set(accountId, [...(this.calendarItems.get(accountId) ?? []), item]);
    if (relationshipId !== undefined) {
      this.lessonRelationships.set(item, relationshipId);
    }
  }

  addQueueItem(tutorEmail: string, item: ReviewQueueItem): void {
    const accountId = this.account(tutorEmail).me.id;
    this.queueItems.set(accountId, [...(this.queueItems.get(accountId) ?? []), item]);
  }

  addJoinRequest(tutorEmail: string, request: TutorJoinRequest): void {
    const accountId = this.account(tutorEmail).me.id;
    this.joinRequests.set(accountId, [...(this.joinRequests.get(accountId) ?? []), request]);
  }

  setTutorCode(email: string, code: TutorCode): void {
    this.tutorCodes.set(this.account(email).me.id, code);
  }

  addAssignment(studentEmail: string, item: StudentAssignmentItem): void {
    const accountId = this.account(studentEmail).me.id;
    this.assignments.set(accountId, [...(this.assignments.get(accountId) ?? []), item]);
  }

  setOpenAssignments(cardId: string, count: number): void {
    this.openAssignmentCounts.set(cardId, count);
  }

  studentListReads(): number {
    return this.studentListReadTotal;
  }

  homeReads(): number {
    return this.homeReadCount;
  }

  homeQueries(): readonly string[] {
    return this.homeReadQueries;
  }

  failNextHomeRead(): void {
    this.failingHomeReads += 1;
  }

  pauseHomeReads(): PausedReads {
    let resume = (): void => undefined;
    let notifyReceived = (): void => undefined;
    this.homeReadGate = new Promise((resolve) => {
      resume = (): void => {
        this.homeReadGate = null;
        this.homeReadReceived = (): void => undefined;
        resolve();
      };
    });
    const received = new Promise<void>((resolve) => {
      notifyReceived = resolve;
    });
    this.homeReadReceived = notifyReceived;
    return { resume, received };
  }

  settingsWrites(): readonly string[] {
    return this.writtenSettings;
  }

  refuseNextSettingsWrite(status: number, code: string): void {
    this.settingsWriteRefusals.push(refusal(status, code));
  }

  pauseSettingsWrites(): PausedReads {
    let resume = (): void => undefined;
    let notifyReceived = (): void => undefined;
    this.settingsWriteGate = new Promise((resolve) => {
      resume = (): void => {
        this.settingsWriteGate = null;
        this.settingsWriteReceived = (): void => undefined;
        resolve();
      };
    });
    const received = new Promise<void>((resolve) => {
      notifyReceived = resolve;
    });
    this.settingsWriteReceived = notifyReceived;
    return { resume, received };
  }

  feedbackSeenRequests(): readonly FeedbackSeenRequest[] {
    return this.submissions.feedbackSeenRequests;
  }

  refuseNextFeedbackSeen(status: number, code: string): void {
    this.submissions.refuseNextFeedbackSeen(status, code);
  }

  pauseFeedbackSeen(): PausedReads {
    return this.submissions.pauseFeedbackSeen();
  }

  returnSubmission(submissionId: string): void {
    this.submissions.returnSubmission(submissionId);
  }

  endRelationshipOf(submissionId: string): void {
    const ended = this.submissions.endRelationshipOf(submissionId);
    const tutors = this.tutors.get(ended.studentId);
    if (tutors === undefined) {
      return;
    }
    const endedAt = new Date(this.serverNow()).toISOString();
    this.tutors.set(
      ended.studentId,
      tutors.map((tutor): MyTutor =>
        tutor.relationship_id === ended.relationshipId
          ? { ...tutor, state: 'ended', ended_at: endedAt, ended_by: 'tutor' }
          : tutor,
      ),
    );
  }

  addLesson(detail: LessonDetail, emails: readonly string[]): void {
    this.lessons.set(detail.id, { detail, members: emails.map((email) => this.account(email).me.id) });
  }

  changeLesson(id: string, change: Partial<LessonDetail>): void {
    const lesson = this.lessons.get(id);
    if (lesson === undefined) {
      throw new Error('the fake server has no such lesson');
    }
    this.lessons.set(id, { ...lesson, detail: { ...lesson.detail, ...change, version: lesson.detail.version + 1 } });
  }

  removeLessonMember(id: string, email: string): void {
    const lesson = this.lessons.get(id);
    if (lesson === undefined) {
      throw new Error('the fake server has no such lesson');
    }
    const accountId = this.account(email).me.id;
    this.lessons.set(id, { ...lesson, members: lesson.members.filter((member) => member !== accountId) });
  }

  refuseEmbedding(id: string): void {
    this.embeddingRefused.add(id);
  }

  refuseNextLessonWrite(status: number, code: string, retryAfterSeconds: number | null = null): void {
    this.refusedLessonWrite = { status, code, retryAfterSeconds };
  }

  pauseLessonWrites(): PausedReads {
    let resume = (): void => undefined;
    let notifyReceived = (): void => undefined;
    this.lessonWriteGate = new Promise((resolve) => {
      resume = (): void => {
        this.lessonWriteGate = null;
        this.lessonWriteReceived = (): void => undefined;
        resolve();
      };
    });
    const received = new Promise<void>((resolve) => {
      notifyReceived = resolve;
    });
    this.lessonWriteReceived = notifyReceived;
    return { resume, received };
  }

  pauseCalendarReads(): PausedReads {
    let resume = (): void => undefined;
    let notifyReceived = (): void => undefined;
    this.calendarReadGate = new Promise((resolve) => {
      resume = (): void => {
        this.calendarReadGate = null;
        this.calendarReadReceived = (): void => undefined;
        resolve();
      };
    });
    const received = new Promise<void>((resolve) => {
      notifyReceived = resolve;
    });
    this.calendarReadReceived = notifyReceived;
    return { resume, received };
  }

  failJoinRequestReads(count: number): void {
    this.failingJoinRequestReads += count;
  }

  failNextCalendarRead(): void {
    this.failingCalendarReads += 1;
  }

  failNextStudentListRead(): void {
    this.failingStudentListReads += 1;
  }

  addActiveStudent(tutorEmail: string, displayName: string, email: string | null = null): string {
    const tutorId = this.account(tutorEmail).me.id;
    const id = `00000000-0000-4000-8000-${String(this.cards.size + 1).padStart(12, '0')}`;
    const card: StudentCard = { ...fakeCard(id, displayName), state: 'active', email, invitation: null };
    this.cards.set(id, { tutorId, card });
    return id;
  }

  endStudentRelationship(cardId: string): void {
    const found = this.cards.get(cardId);
    if (found === undefined) {
      throw new Error(`no fake card ${cardId}`);
    }
    const endedAt = new Date(this.serverNow()).toISOString();
    const card: StudentCard = { ...found.card, state: 'ended', ended_at: endedAt, ended_by: 'tutor', groups: [] };
    this.cards.set(cardId, { ...found, card });
    this.groups.removeRelationship(cardId);
  }

  seedGroup(tutorEmail: string, seed: FakeGroupSeedRequest): SeededFakeGroup {
    const relationshipIds = [
      ...(seed.relationshipIds ?? []),
      ...(seed.members ?? []).map((displayName) => this.addActiveStudent(tutorEmail, displayName)),
    ];
    const groupSeed: FakeGroupSeed = {
      name: seed.name,
      relationshipIds,
      ...(seed.colour === undefined ? {} : { colour: seed.colour }),
      ...(seed.futureLessonCount === undefined ? {} : { futureLessonCount: seed.futureLessonCount }),
      ...(seed.hasOpenSeries === undefined ? {} : { hasOpenSeries: seed.hasOpenSeries }),
      ...(seed.archived === undefined ? {} : { archived: seed.archived }),
    };
    const groupId = this.groups.seed(this.account(tutorEmail).me.id, groupSeed, this.serverNow());
    return { groupId, relationshipIds: this.groups.memberIdsOf(groupId) };
  }

  groupMemberIds(groupId: string): readonly string[] {
    return this.groups.memberIdsOf(groupId);
  }

  loseNextGroupWrite(): void {
    this.groups.loseNextWrite();
  }

  failNextGroupWrite(): void {
    this.groups.failNextWrite();
  }

  seedLibrary(tutorEmail: string, seed: FakeLibrarySeed = {}): SeededFakeLibrary {
    return this.library.seed(this.account(tutorEmail).me.id, seed, this.serverNow());
  }

  deleteFromLibrary(id: string): void {
    this.library.remove(id);
  }

  loseNextLibraryMove(): void {
    this.library.loseNextMove();
  }

  failNextLibraryMove(): void {
    this.library.failNextMove();
  }

  pauseStudentListReads(): PausedReads {
    let resume = (): void => undefined;
    let notifyReceived = (): void => undefined;
    this.studentListReadGate = new Promise((resolve) => {
      resume = (): void => {
        this.studentListReadGate = null;
        this.studentListReadReceived = (): void => undefined;
        resolve();
      };
    });
    const received = new Promise<void>((resolve) => {
      notifyReceived = resolve;
    });
    this.studentListReadReceived = notifyReceived;
    return { resume, received };
  }

  addIssue(email: string, item: components['schemas']['IssueItem']): void {
    const accountId = this.account(email).me.id;
    this.issueItems.set(accountId, [...(this.issueItems.get(accountId) ?? []), item]);
  }

  lessonReads(id: string): number {
    return this.lessonDetailReads.get(id) ?? 0;
  }

  serverNow(): number {
    return Date.UTC(2026, 10, 1) + this.nowSeconds * 1_000;
  }

  addTemplate(email: string, template: components['schemas']['Template']): void {
    this.library.addTemplate(this.account(email).me.id, template);
  }

  failNextTemplateRead(): void {
    this.failingTemplateReads += 1;
  }

  addTemplates(email: string, count: number): void {
    const accountId = this.account(email).me.id;
    this.templateCounts.set(accountId, (this.templateCounts.get(accountId) ?? 0) + count);
  }

  refuseNextLibraryUpload(status: number, code: string): void {
    this.libraryUploadRefusals.push(refusal(status, code));
  }

  refuseNextHomeworkUpload(status: number, code: string): void {
    this.homeworkUploadRefusals.push(refusal(status, code));
  }

  addSubmission(
    studentEmail: string,
    tutorEmail: string,
    submission: components['schemas']['StudentSubmission'],
    programLessons: readonly PublishedLesson[] = [],
  ): void {
    this.submissions.add(this.account(studentEmail).me.id, this.account(tutorEmail).me.id, submission, programLessons);
  }

  addReviewedSubmission(tutorEmail: string, submission: components['schemas']['TutorSubmission']): void {
    this.submissions.addReviewed(this.account(tutorEmail).me.id, submission);
  }

  submissionReads(id: string): number {
    return this.submissions.readsOf(id);
  }

  refuseNextAnswerSave(status: number, code: string, fields: readonly FieldProblem[] = []): void {
    this.submissions.refuseNextSave(status, code, fields);
  }

  fillFileQuota(tutorEmail: string): void {
    this.submissions.fillQuota(this.account(tutorEmail).me.id);
  }

  refuseNextLibraryUploadAsTooLarge(fieldCode: string): void {
    this.libraryUploadRefusals.push(
      json(413, {
        error: {
          code: 'payload_too_large',
          message: 'payload_too_large',
          request_id: 'fake-request',
          fields: [{ path: 'body.file', code: fieldCode }],
        },
      }),
    );
  }

  addNotification(email: string, notification: Notification): void {
    const accountId = this.account(email).me.id;
    const newestFirst = [...(this.notifications.get(accountId) ?? []), notification].sort(
      (left, right) => Date.parse(right.created_at) - Date.parse(left.created_at) || right.id.localeCompare(left.id),
    );
    this.notifications.set(accountId, newestFirst);
  }

  eraseCardEmail(cardId: string): void {
    const found = this.cards.get(cardId);
    if (found === undefined) {
      throw new Error(`no fake card ${cardId}`);
    }
    this.cards.set(cardId, { ...found, card: { ...found.card, email: null, email_erased: true, invitation: null } });
  }

  failNextCardRead(): void {
    this.failingCardReads += 1;
  }

  failNextCardWrite(): void {
    this.failingCardWrites += 1;
  }

  pauseCardWrites(): PausedReads {
    let resume = (): void => undefined;
    let notifyReceived = (): void => undefined;
    this.cardWriteGate = new Promise((resolve) => {
      resume = (): void => {
        this.cardWriteGate = null;
        this.cardWriteReceived = (): void => undefined;
        resolve();
      };
    });
    const received = new Promise<void>((resolve) => {
      notifyReceived = resolve;
    });
    this.cardWriteReceived = notifyReceived;
    return { resume, received };
  }

  failNextAccountCheck(): void {
    this.failingAccountChecks += 1;
  }

  failNextAccountRead(): void {
    this.failingAccountReads += 1;
  }

  failNextSignOut(): void {
    this.failingSignOuts += 1;
  }

  failNextInvitationRead(): void {
    this.failingInvitationReads += 1;
  }

  failNextPreferenceSave(): void {
    this.failingPreferenceSaves += 1;
  }

  failNextUnsubscribe(): void {
    this.failingUnsubscribes += 1;
  }

  unsubscribeToken(email: string, group: EmailGroup): string {
    const token = `${fakeTokenPrefix}unsubscribe-${String(this.unsubscribeGrants.size + 1)}`;
    this.unsubscribeGrants.set(token, { accountId: this.account(email).me.id, group });
    return token;
  }

  emailGroupEnabled(email: string, group: EmailGroup): boolean {
    return this.emailEnabledFor(this.account(email).me.id, group);
  }

  failNextRefresh(): void {
    this.failingRefreshes += 1;
  }

  loseNextRefresh(): void {
    this.lostRefreshes += 1;
  }

  block(email: string): void {
    this.blockWithoutRevoking(email);
    this.revokeSessionsOf(email);
  }

  blockWithoutRevoking(email: string): void {
    this.account(email).blocked = true;
  }

  revokeSessionsOf(email: string): void {
    const account = this.account(email);
    for (const session of this.sessions.values()) {
      if (session.accountId === account.me.id) {
        session.revoked = true;
      }
    }
  }

  seedExport(email: string, current: Export | null, nextAllowedAt: string | null = null): void {
    this.exportsHeld.set(this.account(email).me.id, { current, nextAllowedAt });
  }

  finishExportOf(token: string): void {
    const accountId = this.issuedBy(token);
    const held = accountId === undefined ? undefined : this.exportsHeld.get(accountId);
    if (accountId === undefined || held?.current === null || held === undefined) {
      throw new Error('the fake server holds no export for this token');
    }
    const now = this.serverNow();
    this.exportsHeld.set(accountId, {
      current: {
        ...held.current,
        state: 'ready',
        progress: null,
        built_at: new Date(now).toISOString(),
        expires_at: new Date(now + exportRetentionMilliseconds).toISOString(),
        size_bytes: 4_096,
      },
      nextAllowedAt: new Date(Date.parse(held.current.requested_at) + exportStartLimitMilliseconds).toISOString(),
    });
  }

  refuseNextExportRequest(status: number, code: string, retryAfterSeconds: number | null = null): void {
    this.exportRequestRefusals.push(plannedRefusal(status, code, retryAfterSeconds));
  }

  refuseNextExportDeletion(status: number, code: string, retryAfterSeconds: number | null = null): void {
    this.exportDeletionRefusals.push(plannedRefusal(status, code, retryAfterSeconds));
  }

  refuseNextExportDownload(status: number, code: string, retryAfterSeconds: number | null = null): void {
    this.exportDownloadRefusals.push(plannedRefusal(status, code, retryAfterSeconds));
  }

  failNextExportRead(): void {
    this.failingExportReads += 1;
  }

  holdNextExportRead(): HeldRead {
    let resume = (): void => undefined;
    let notifyReceived = (): void => undefined;
    let notifyConsumed = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      resume = resolve;
    });
    const received = new Promise<void>((resolve) => {
      notifyReceived = resolve;
    });
    const consumed = new Promise<void>((resolve) => {
      notifyConsumed = resolve;
    });
    this.nextExportReadHold = { gate, received: notifyReceived, consumed: notifyConsumed };
    return { resume, received, consumed };
  }

  get exportReadsAnswered(): number {
    return this.exportReadAnswerCount;
  }

  get exportReads(): number {
    return this.exportReadCount;
  }

  get exportRequests(): number {
    return this.exportRequestCount;
  }

  get exportDownloadsMinted(): number {
    return this.exportMintCount;
  }

  private account(email: string): FakeAccount {
    const account = this.accounts.get(email);
    if (account === undefined) {
      throw new Error('no fake account has this email');
    }
    return account;
  }

  liveSessionOf(token: string): { readonly accountId: string; readonly sessionId: number } | null {
    const access = this.tokens.get(token);
    const session = this.sessionOf(token);
    if (access === undefined || session === undefined || this.refusedToken(token) !== null) {
      return null;
    }
    return { accountId: session.accountId, sessionId: access.sessionId };
  }

  sessionIsLive(sessionId: number): boolean {
    const session = this.sessions.get(sessionId);
    return session !== undefined && !session.revoked;
  }

  issuedBy(token: string): string | undefined {
    const access = this.tokens.get(token);
    const session = access === undefined ? undefined : this.sessions.get(access.sessionId);
    return session?.accountId;
  }

  transport(): AuthTransport {
    return {
      login: (email, password) => this.login(email, password),
      refresh: (signal, sessionId) => this.refresh(signal, sessionId),
      me: (token, signal) => this.checkAccount(token, signal),
      send: (request, upload) => this.send(request, upload),
    };
  }

  private async login(email: string, password: string): Promise<Response> {
    await nextTurn();
    const account = this.accounts.get(email);
    if (account?.password !== password) {
      return refusal(401, 'invalid_credentials');
    }
    if (account.blocked) {
      return refusal(403, 'account_blocked');
    }
    const session: FakeSession = {
      id: this.sessions.size + 1,
      accountId: account.me.id,
      generation: 1,
      revoked: false,
    };
    this.sessions.set(session.id, session);
    this.storedRefresh = { sessionId: session.id, generation: 1 };
    return json(200, { access_token: this.issue(session.id), expires_in: accessTokenSeconds });
  }

  private async refresh(signal: AbortSignal, sessionId?: string): Promise<Response> {
    if (this.refreshBodies !== null) signal.throwIfAborted();
    const presented = this.storedRefresh;
    await nextTurn();
    if (sessionId !== undefined && sessionId !== presented?.sessionId.toString(16).padStart(32, '0')) {
      this.refreshCount += 1;
      return new Response(null, { status: 204 });
    }
    const lost = this.lostRefreshes > 0;
    if (lost) {
      this.lostRefreshes -= 1;
    }
    const answer = this.failingRefreshes > 0 ? this.failRefresh() : this.rotate(lost ? null : presented);
    this.refreshReceived();
    await this.refreshGate;
    if (lost) {
      throw new TypeError('the connection was lost before the refresh answered');
    }
    return this.refreshBodies === null ? answer : this.refreshBodies.response(answer, signal);
  }

  private failRefresh(): Response {
    this.failingRefreshes -= 1;
    this.refreshCount += 1;
    return refusal(503, 'service_unavailable');
  }

  private rotate(presented: RefreshCookie | null): Response {
    this.refreshCount += 1;
    if (presented === null) {
      return new Response(null, { status: 204 });
    }
    const session = this.sessions.get(presented.sessionId);
    if (session === undefined || session.revoked || presented.generation !== session.generation) {
      if (session !== undefined && !session.revoked) {
        session.revoked = true;
        this.reuse = true;
      }
      this.storedRefresh = null;
      return refusal(401, 'unauthenticated');
    }
    if ([...this.accounts.values()].some((account) => account.me.id === session.accountId && account.blocked)) {
      return refusal(403, 'account_blocked');
    }
    session.generation += 1;
    this.grantedRefreshes += 1;
    this.storedRefresh = { sessionId: session.id, generation: session.generation };
    return json(200, { access_token: this.issue(session.id), expires_in: accessTokenSeconds });
  }

  private async checkAccount(token: string, signal: AbortSignal): Promise<Response> {
    await nextTurn();
    if (this.failingAccountChecks > 0) {
      this.failingAccountChecks -= 1;
      return refusal(503, 'service_unavailable');
    }
    const answer = this.answerMe(token);
    return this.accountBodies === null ? answer : this.accountBodies.response(answer, signal);
  }

  private async send(request: Request, upload?: UploadTransfer): Promise<Response> {
    this.chat.observeInitialReadInvocation(request.method, request.url, request.signal);
    await nextTurn();
    const token = request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
    this.sent.push(token);
    const address = new URL(request.url);
    this.addresses.push(address);
    const path = address.pathname;
    if (path === '/api/v1/users/me' && request.method === 'PATCH') {
      return this.writeAccount(token, request);
    }
    if (path === '/api/v1/users/me') {
      return this.readAccount(token, request.signal);
    }
    const accountId = this.sessionOf(token)?.accountId;
    const caller = [...this.accounts.values()].find((account) => account.me.id === accountId)?.me;
    const publicRead = request.method === 'GET' && path.startsWith(invitationPathPrefix);
    const publicUnsubscribe = path === unsubscribePreviewPath || path === unsubscribePath;
    if (!publicRead && !publicUnsubscribe) {
      const invalid = this.refusedToken(token);
      if (invalid !== null) {
        return invalid;
      }
    }
    if (!publicRead && !publicUnsubscribe && caller !== undefined) {
      const audienceRefusal = fakeAudienceRefusal(request.method, path, caller);
      if (audienceRefusal !== null) {
        return audienceRefusal;
      }
    }
    if (
      path === '/api/v1/uploads' &&
      request.method === 'POST' &&
      address.searchParams.get('context') === 'library' &&
      caller !== undefined
    ) {
      return this.uploadToLibrary(request, caller, upload);
    }
    if (this.library.handles(request.method, path) && caller !== undefined) {
      return this.library.handle(request, caller.id, this.serverNow(), this.templateCounts.get(caller.id) ?? 0);
    }
    if (request.method === 'GET' && path.startsWith(templatePathPrefix) && caller !== undefined) {
      return this.readTemplate(caller, decodeURIComponent(path.slice(templatePathPrefix.length)));
    }
    if (request.method === 'GET' && path === issuesPath && caller !== undefined) {
      return json(200, { items: this.issueItems.get(caller.id) ?? [], next_cursor: null });
    }
    if (request.method === 'GET' && path === homePath && caller !== undefined) {
      return this.readHome(caller, address);
    }
    if (path === tutorSettingsPath && caller !== undefined) {
      return this.answerTutorSettings(request, caller);
    }
    if (request.method === 'GET' && path === tutorCodePath && caller !== undefined) {
      return json(200, this.codeOf(caller));
    }
    if (path === '/api/v1/uploads' && request.method === 'POST' && caller !== undefined) {
      request.signal.throwIfAborted();
      const homeworkRefusal = homeworkUploadContexts.has(address.searchParams.get('context') ?? '')
        ? this.homeworkUploadRefusals.shift()
        : undefined;
      if (homeworkRefusal !== undefined) {
        return homeworkRefusal;
      }
      const body = upload?.body ?? (await request.formData());
      const file = body.get('file');
      if (upload !== undefined && file !== null && typeof file !== 'string') upload.progress(file.size, file.size);
      if (address.searchParams.get('context') === 'answer') {
        return this.submissions.upload(request, caller, body, Date.UTC(2026, 10, 1) + this.nowSeconds * 1_000);
      }
      return this.chat.upload(request, caller, body, Date.UTC(2026, 10, 1) + this.nowSeconds * 1_000);
    }
    if (path === '/api/v1/channels' || path.startsWith('/api/v1/channels/') || path.startsWith('/api/v1/messages/')) {
      const invalid = this.refusedToken(token);
      if (invalid !== null) {
        return invalid;
      }
      if (caller === undefined) {
        return refusal(401, 'unauthenticated');
      }
      return this.chat.handle(request, caller, Date.UTC(2026, 10, 1) + this.nowSeconds * 1_000);
    }
    if (this.groups.handles(path) && caller !== undefined) {
      return this.groups.handle(request, caller.id, this.serverNow());
    }
    if (this.submissions.handles(path)) {
      if (caller === undefined) {
        return refusal(401, 'unauthenticated');
      }
      return this.submissions.handle(request, caller);
    }
    if ((path === exportsPath || path.startsWith(`${exportsPath}/`)) && caller !== undefined) {
      return this.answerExport(request, caller, path);
    }
    if (path === studentBalancesPath && request.method === 'GET') {
      if (caller === undefined) return refusal(401, 'unauthenticated');
      const tutors = (this.tutors.get(caller.id) ?? [])
        .filter((row) => row.state === 'active')
        .map((row): components['schemas']['StudentFinanceTutor'] => {
          const id = this.financeTutorIds.get(row.relationship_id);
          if (id === undefined) throw new Error('Missing seeded finance tutor');
          return { tutor_id: id, relationship_id: row.relationship_id, balance: 0 };
        });
      const response = json(200, { tutors });
      response.headers.set('Cache-Control', 'no-store');
      return response;
    }
    if (path === '/api/v1/tutors' && request.method === 'GET') {
      const invalid = this.refusedToken(token);
      if (invalid !== null) {
        return invalid;
      }
      return json(200, { tutors: this.tutors.get(accountId ?? '') ?? [] });
    }
    if (path === '/api/v1/students' || path.startsWith(cardPathPrefix)) {
      return this.answerCards(request, token, address);
    }
    if (request.method === 'GET' && path.startsWith(invitationPathPrefix)) {
      return this.answerInvitation(decodeURIComponent(path.slice(invitationPathPrefix.length)));
    }
    if (request.method === 'GET' && path === `${joinRequestsPath}/count` && caller !== undefined) {
      return json(200, { count: Math.min(this.visibleJoinRequests(caller.id).length, homeCountCap) });
    }
    if (request.method === 'GET' && path === joinRequestsPath) {
      return this.readJoinRequests(token, address.searchParams);
    }
    if (request.method === 'GET' && path === calendarPath) {
      return this.readCalendar(token, address.searchParams);
    }
    if (request.method === 'GET' && path.startsWith(financeLessonPrefix)) {
      return this.lessonFinance(path.slice(financeLessonPrefix.length), caller);
    }
    if (path.startsWith(lessonPathPrefix)) {
      return this.answerLesson(request, path.slice(lessonPathPrefix.length), caller);
    }
    if (path === emailPreferencesPath) {
      return this.answerPreferences(request, token);
    }
    if (path === unsubscribePreviewPath || path === unsubscribePath) {
      return this.answerUnsubscribe(request, path);
    }
    if (path !== '/api/v1/auth/logout') {
      return refusal(404, 'not_found');
    }
    const refused = this.refusedToken(token);
    if (refused !== null) {
      return refused;
    }
    this.signOutCount += 1;
    this.signOutReceived();
    await this.signOutGate;
    if (this.failingSignOuts > 0) {
      this.failingSignOuts -= 1;
      return refusal(503, 'service_unavailable');
    }
    const session = this.sessionOf(token);
    if (session !== undefined) {
      session.revoked = true;
    }
    this.storedRefresh = null;
    return new Response(null, { status: 204 });
  }

  private async answerExport(request: Request, caller: Me, path: string): Promise<Response> {
    if (path === exportsPath && request.method === 'POST') {
      return this.requestExport(request, caller);
    }
    if (path === currentExportPath && request.method === 'GET') {
      this.exportReadCount += 1;
      if (this.failingExportReads > 0) {
        this.failingExportReads -= 1;
        this.exportReadAnswerCount += 1;
        return refusal(503, 'service_unavailable');
      }
      const body = this.currentExportOf(caller.id);
      const hold = this.nextExportReadHold;
      this.nextExportReadHold = null;
      if (hold === null) {
        this.exportReadAnswerCount += 1;
        return json(200, body);
      }
      hold.received();
      await hold.gate;
      this.exportReadAnswerCount += 1;
      return jsonReportingConsumption(body, hold.consumed);
    }
    if (path === currentExportPath && request.method === 'DELETE') {
      const planned = this.exportDeletionRefusals.shift();
      if (planned !== undefined) {
        return planned;
      }
      const held = this.exportsHeld.get(caller.id);
      if (held !== undefined) {
        this.exportsHeld.set(caller.id, { current: null, nextAllowedAt: held.nextAllowedAt });
      }
      return new Response(null, { status: 204 });
    }
    if (path === exportDownloadPath && request.method === 'POST') {
      return this.mintExportDownload(caller.id);
    }
    return refusal(405, 'method_not_allowed');
  }

  private currentExportOf(accountId: string): CurrentExport {
    const held = this.exportsHeld.get(accountId);
    const nextAllowedAt =
      held?.nextAllowedAt !== null &&
      held?.nextAllowedAt !== undefined &&
      Date.parse(held.nextAllowedAt) > this.serverNow()
        ? held.nextAllowedAt
        : null;
    const current = held?.current ?? null;
    return {
      export: current === null ? null : { ...current, next_allowed_at: nextAllowedAt },
      next_allowed_at: nextAllowedAt,
    };
  }

  private async requestExport(request: Request, caller: Me): Promise<Response> {
    this.exportRequestCount += 1;
    const planned = this.exportRequestRefusals.shift();
    if (planned !== undefined) {
      return planned;
    }
    const body: unknown = await request.json();
    const password =
      typeof body === 'object' && body !== null && 'password' in body && typeof body.password === 'string'
        ? body.password
        : null;
    if (password === null) {
      return fieldRefusal('body.password', 'required');
    }
    const passwordRefusal = this.currentPasswordRefusal(caller.id, password);
    if (passwordRefusal !== null) {
      return passwordRefusal;
    }
    const now = this.serverNow();
    const held = this.exportsHeld.get(caller.id) ?? { current: null, nextAllowedAt: null };
    if (held.current?.state === 'queued' || held.current?.state === 'building') {
      return refusal(409, 'export_in_progress');
    }
    if (held.nextAllowedAt !== null && Date.parse(held.nextAllowedAt) > now) {
      return refusalRetryingAfter(429, 'rate_limited', Math.ceil((Date.parse(held.nextAllowedAt) - now) / 1_000));
    }
    this.exportIds += 1;
    const created: Export = {
      id: `00000000-0000-4000-a000-${String(this.exportIds).padStart(12, '0')}`,
      state: 'queued',
      failure: null,
      requested_at: new Date(now).toISOString(),
      built_at: null,
      expires_at: null,
      size_bytes: null,
      progress: null,
      next_allowed_at: null,
    };
    this.exportsHeld.set(caller.id, { current: created, nextAllowedAt: held.nextAllowedAt });
    return json(202, created);
  }

  private currentPasswordRefusal(accountId: string, password: string): Response | null {
    const now = this.serverNow();
    const window = Math.floor(now / currentPasswordWindowMilliseconds);
    const counted = this.wrongCurrentPasswords.get(accountId);
    const failures = counted?.window === window ? counted.count : 0;
    if (failures >= currentPasswordFailureLimit) {
      const windowEnd = (window + 1) * currentPasswordWindowMilliseconds;
      return refusalRetryingAfter(429, 'rate_limited', Math.max(1, Math.ceil((windowEnd - now) / 1_000)));
    }
    const account = [...this.accounts.values()].find((candidate) => candidate.me.id === accountId);
    if (account?.password !== password) {
      this.wrongCurrentPasswords.set(accountId, { window, count: failures + 1 });
      return fieldRefusal('body.password', 'incorrect');
    }
    return null;
  }

  private mintExportDownload(accountId: string): Response {
    const planned = this.exportDownloadRefusals.shift();
    if (planned !== undefined) {
      return planned;
    }
    const now = this.serverNow();
    const current = this.exportsHeld.get(accountId)?.current ?? null;
    if (current?.state !== 'ready' || current.expires_at === null || Date.parse(current.expires_at) <= now) {
      return refusal(404, 'not_found');
    }
    this.exportMintCount += 1;
    return json(200, {
      url: `${fakeStorageOrigin}/exports/${current.id}.zip?X-Amz-Signature=fake-${String(this.exportMintCount)}`,
      expires_at: new Date(now + exportAddressMilliseconds).toISOString(),
    });
  }

  private async answerCards(request: Request, token: string, address: URL): Promise<Response> {
    const path = address.pathname;
    const refused = this.refusedToken(token);
    if (refused !== null) {
      return refused;
    }
    const tutorId = this.sessionOf(token)?.accountId ?? '';
    const caller = [...this.accounts.values()].find((account) => account.me.id === tutorId);
    if (caller?.me.role !== 'tutor') {
      return refusal(404, 'not_found');
    }
    if (request.method === 'POST' && path === '/api/v1/students') {
      const body: unknown = await request.json();
      if (
        typeof body !== 'object' ||
        body === null ||
        !('display_name' in body) ||
        typeof body.display_name !== 'string'
      ) {
        return refusal(422, 'validation_failed');
      }
      const id = `00000000-0000-4000-8000-${String(this.cards.size + 1).padStart(12, '0')}`;
      const card = fakeCard(id, body.display_name);
      this.cards.set(id, { tutorId, card });
      return json(201, card);
    }
    if (request.method === 'GET' && path === '/api/v1/students') {
      const requestedState = address.searchParams.get('state');
      const listedStates = requestedState === null ? null : studentListStates[requestedState];
      if (
        [...address.searchParams.keys()].some((name) => !supportedStudentListParameters.has(name)) ||
        listedStates === undefined ||
        Array.from(address.searchParams.get('q') ?? '').length > maximumStudentSearchLength
      ) {
        return refusal(422, 'validation_failed');
      }
      const invalidFlag = studentListFlags.find((name) => {
        const values = address.searchParams.getAll(name);
        return values.length > 0 && (values.length !== 1 || values[0] !== '1');
      });
      if (invalidFlag !== undefined) {
        return fieldRefusal(`query.${invalidFlag}`, 'invalid');
      }
      this.studentListReadTotal += 1;
      this.studentListReadReceived();
      await this.studentListReadGate;
      if (this.failingStudentListReads > 0) {
        this.failingStudentListReads -= 1;
        return refusal(503, 'service_unavailable');
      }
      const search = address.searchParams.get('q')?.toLowerCase() ?? null;
      const newestFirst = [...this.cards.values()]
        .filter((found) => found.tutorId === tutorId)
        .filter((found) => listedStates === null || listedStates.has(found.card.state))
        .filter((found) => search === null || matchesSearch(found.card, search))
        .map((found) => summaryOf(found.card, this.openAssignmentsOf(tutorId, found.card.id)))
        .filter((summary) => !address.searchParams.has('open_work') || summary.open_assignments > 0)
        .filter(
          (summary) =>
            !address.searchParams.has('no_lesson') ||
            (studentListStates.lessons?.has(summary.state) === true && summary.next_lesson === null),
        )
        .reverse();
      const page = pageOf(newestFirst, address.searchParams);
      if (page === null) {
        return refusal(422, 'validation_failed');
      }
      if (!address.searchParams.has('summary') || address.searchParams.has('cursor')) {
        return json(200, page);
      }
      const tutorCards = [...this.cards.values()].filter((found) => found.tutorId === tutorId);
      const countOf = (state: string): number =>
        tutorCards.filter((found) => studentListStates[state]?.has(found.card.state) === true).length;
      return json(200, {
        ...page,
        counts: { active: countOf('active'), invited: countOf('invited'), ended: countOf('ended') },
      });
    }
    const cardPath = path.slice(cardPathPrefix.length);
    const invitationAction = cardPath.endsWith('/invitation') || cardPath.endsWith('/invitation/send');
    const found = this.cards.get(invitationAction ? cardPath.slice(0, cardPath.indexOf('/')) : cardPath);
    if (found?.tutorId !== tutorId) {
      return refusal(404, 'not_found');
    }
    if (invitationAction) {
      return request.method === 'POST' && found.card.email_erased
        ? refusal(409, 'email_erased')
        : refusal(404, 'not_found');
    }
    if (request.method === 'PATCH') {
      return this.writeCard(found, await request.text());
    }
    if (request.method !== 'GET') {
      return refusal(404, 'not_found');
    }
    if (this.failingCardReads > 0) {
      this.failingCardReads -= 1;
      return refusal(503, 'service_unavailable');
    }
    return json(200, {
      ...found.card,
      next_lessons: [],
      open_assignments: this.openAssignmentsOf(tutorId, found.card.id),
      awaiting_review: this.submissions.awaitingReviewCount(tutorId, found.card.id),
    });
  }

  private async writeCard(found: FakeCard, body: string): Promise<Response> {
    this.writtenCards.push({ cardId: found.card.id, body });
    this.cardWriteReceived();
    await this.cardWriteGate;
    if (this.failingCardWrites > 0) {
      this.failingCardWrites -= 1;
      return refusal(503, 'service_unavailable');
    }
    const patch: unknown = JSON.parse(body);
    if (typeof patch !== 'object' || patch === null || !('notes' in patch) || typeof patch.notes !== 'string') {
      return refusal(422, 'validation_failed');
    }
    const card: StudentCard = { ...found.card, notes: patch.notes };
    this.cards.set(card.id, { tutorId: found.tutorId, card });
    return json(200, card);
  }

  private answerInvitation(invitationToken: string): Response {
    if (this.failingInvitationReads > 0) {
      this.failingInvitationReads -= 1;
      return refusal(503, 'service_unavailable');
    }
    const found = invitationToken.startsWith(fakeTokenPrefix)
      ? this.cards.get(invitationToken.slice(fakeTokenPrefix.length))
      : undefined;
    const tutor = [...this.accounts.values()].find((account) => account.me.id === found?.tutorId);
    if (found?.card.state !== 'invited' || tutor === undefined) {
      return refusal(404, 'not_found');
    }
    return json(200, { tutor: { name: tutor.me.name, avatar_id: tutor.me.avatar_id, subjects: [] } });
  }

  private async readJoinRequests(token: string, query: URLSearchParams): Promise<Response> {
    const refused = this.refusedToken(token);
    this.joinRequestReadReceived();
    await this.joinRequestReadGate;
    if (refused !== null) {
      return refused;
    }
    const callerId = this.sessionOf(token)?.accountId ?? '';
    const caller = [...this.accounts.values()].find((account) => account.me.id === callerId);
    if (caller?.me.role !== 'tutor') {
      return refusal(404, 'not_found');
    }
    if (this.failingJoinRequestReads > 0) {
      this.failingJoinRequestReads -= 1;
      return refusal(500, 'internal');
    }
    const page = pageOf(this.visibleJoinRequests(callerId), query);
    return page === null ? refusal(422, 'validation_failed') : json(200, page);
  }

  private visibleJoinRequests(tutorId: string): TutorJoinRequest[] {
    const now = this.serverNow();
    return (this.joinRequests.get(tutorId) ?? [])
      .filter((request) => Date.parse(request.expires_at) > now)
      .sort(
        (left, right) => Date.parse(left.created_at) - Date.parse(right.created_at) || left.id.localeCompare(right.id),
      );
  }

  private openAssignmentsOf(tutorId: string, cardId: string): number {
    return this.openAssignmentCounts.get(cardId) ?? this.submissions.openCount(tutorId, cardId);
  }

  private clearFeedbackNew(studentId: string, submissionId: string): void {
    const items = this.assignments.get(studentId);
    if (items !== undefined) {
      this.assignments.set(
        studentId,
        items.map((item) => (item.submission_id === submissionId ? { ...item, feedback_new: false } : item)),
      );
    }
  }

  private settingsOf(tutorId: string): TutorSettings {
    return this.tutorSettings.get(tutorId) ?? defaultTutorSettings;
  }

  private codeOf(caller: Me): TutorCode {
    return this.tutorCodes.get(caller.id) ?? { code: defaultTutorCode, active: caller.state === 'active' };
  }

  private async answerTutorSettings(request: Request, caller: Me): Promise<Response> {
    if (request.method === 'GET') {
      return json(200, this.settingsOf(caller.id));
    }
    if (request.method !== 'PATCH') {
      return refusal(405, 'method_not_allowed');
    }
    const body = await request.text();
    this.writtenSettings.push(body);
    this.settingsWriteReceived();
    await this.settingsWriteGate;
    const refused = settingsPatchRefusal(body) ?? this.settingsWriteRefusals.shift();
    if (refused !== undefined) {
      return refused;
    }
    const settings: TutorSettings = { ...this.settingsOf(caller.id), onboarding_dismissed: true };
    this.tutorSettings.set(caller.id, settings);
    return json(200, settings);
  }

  private async readHome(caller: Me, address: URL): Promise<Response> {
    this.homeReadCount += 1;
    this.homeReadQueries.push(address.search);
    this.homeReadReceived();
    await this.homeReadGate;
    if (this.failingHomeReads > 0) {
      this.failingHomeReads -= 1;
      return refusal(503, 'service_unavailable');
    }
    if (caller.role === 'tutor') {
      return address.searchParams.has('tutor')
        ? fieldRefusal('query.tutor', 'not_allowed')
        : json(200, this.tutorHome(caller));
    }
    const current = (this.tutors.get(caller.id) ?? []).filter(isCurrentTutor);
    const filter = homeFilter(current, address.searchParams.getAll('tutor'));
    return filter === null ? refusal(404, 'not_found') : json(200, this.studentHome(caller, current, filter));
  }

  private tutorHome(caller: Me): TutorHome {
    const now = this.serverNow();
    const unconfirmed = caller.state === 'unverified';
    const dayStart = localDayStart(now, caller.timezone, 0);
    const calendar = byStart(this.calendarItems.get(caller.id) ?? []);
    const today = calendar.filter(startsWithin(dayStart, localDayStart(now, caller.timezone, 1)));
    const queue = [...(this.queueItems.get(caller.id) ?? [])].sort(queueOrder);
    const deadlines = (this.issueItems.get(caller.id) ?? [])
      .filter((issue) => issue.status === 'active' && issue.deadline_at !== null)
      .filter((issue) => {
        const deadline = Date.parse(issue.deadline_at ?? '');
        return deadline > now && deadline <= now + homeDeadlineWindowMilliseconds;
      })
      .sort(
        (left, right) =>
          Date.parse(left.deadline_at ?? '') - Date.parse(right.deadline_at ?? '') || left.id.localeCompare(right.id),
      );
    const requests = this.visibleJoinRequests(caller.id);
    return {
      recent_updates: this.tutorRecentUpdates(caller),
      today_lessons: today.slice(0, homeListLimit),
      today_lessons_count: today.length,
      needs_checking: unconfirmed
        ? null
        : { count: Math.min(queue.length, homeCountCap), items: queue.slice(0, homePanelLimit) },
      upcoming_deadlines: unconfirmed
        ? null
        : {
            count: Math.min(deadlines.length, homeCountCap),
            items: deadlines.slice(0, homePanelLimit).map(issueListItem),
          },
      unread_channels: this.chat.homeUnreadChannels(caller),
      join_requests: unconfirmed
        ? null
        : {
            count: Math.min(requests.length, homeCountCap),
            items: requests.slice(0, homePanelLimit),
            next_cursor: requests.length > homePanelLimit ? `${cursorPrefix}${String(homePanelLimit)}` : null,
          },
      tutor_code: this.codeOf(caller),
      checklist: {
        onboarding_dismissed: this.settingsOf(caller.id).onboarding_dismissed,
        steps: {
          profile: (caller.bio ?? '') !== '' || (caller.subjects ?? []).length > 0,
          student: unconfirmed ? null : [...this.cards.values()].some((found) => found.tutorId === caller.id),
          lesson: calendar.some(startsWithin(dayStart, localDayStart(now, caller.timezone, homeLookaheadDays))),
          assignment: this.templateCountOf(caller.id) > 0,
        },
      },
    };
  }

  private studentHome(caller: Me, current: readonly CurrentTutor[], filter: HomeFilter): StudentHome {
    const now = this.serverNow();
    const dayStart = localDayStart(now, caller.timezone, 0);
    const lookaheadEnd = localDayStart(now, caller.timezone, homeLookaheadDays);
    const candidatesFrom = Math.min(dayStart, now - lessonEndGraceMilliseconds);
    const lessons = byStart(this.calendarItems.get(caller.id) ?? []).filter(
      (item) =>
        Date.parse(item.ends_at) > candidatesFrom &&
        Date.parse(item.starts_at) < lookaheadEnd &&
        this.lessonInFilter(item, filter),
    );
    const stillOn = (item: CalendarItem): boolean => {
      switch (item.status) {
        case 'cancelled':
          return Date.parse(item.starts_at) >= now;
        case 'ended':
          return false;
        case 'live':
          return Date.parse(item.ends_at) + lessonEndGraceMilliseconds > now;
        case 'scheduled':
          return Date.parse(item.ends_at) > now;
      }
    };
    const upcoming = lessons.filter(stillOn);
    const nextSevenDays = upcoming.filter((item) => Date.parse(item.starts_at) < now + homeWeekMilliseconds);
    const work = this.assignments.get(caller.id) ?? [];
    const inFilter = (item: StudentAssignmentItem): boolean =>
      filter.relationshipId === null || item.tutor.relationship_id === filter.relationshipId;
    const todo = work.filter((item) => todoStatuses.has(item.status)).sort(todoOrder);
    const checked = work.filter((item) => item.status === 'checked').sort(checkedOrder);
    return {
      recent_updates: this.studentRecentUpdates(caller),
      next_lesson: upcoming.find((item) => item.status !== 'cancelled') ?? null,
      today_lessons_count: lessons
        .filter((item) => item.status !== 'cancelled')
        .filter(startsWithin(dayStart, localDayStart(now, caller.timezone, 1))).length,
      todo: { count: Math.min(todo.length, homeCountCap), items: todo.filter(inFilter).slice(0, homePanelLimit) },
      recently_checked: checked.filter(inFilter).slice(0, homePanelLimit),
      next_seven_days: nextSevenDays.slice(0, homeListLimit),
      next_seven_days_count: nextSevenDays.length,
      tutors: current.slice(0, homeListLimit).map(homeTutor),
      tutors_count: current.length,
    };
  }

  private recentNotifications(caller: Me): Notification[] {
    const after = this.serverNow() - recentUpdateWindowMilliseconds;
    return (this.notifications.get(caller.id) ?? []).filter((item) => Date.parse(item.created_at) > after);
  }

  private tutorRecentUpdates(caller: Me): TutorHome['recent_updates'] {
    const items: TutorHome['recent_updates'] = [];
    for (const row of this.recentNotifications(caller)) {
      const event = row.event;
      if (
        event === 'invitation.accepted' ||
        event === 'relationship.ended' ||
        event === 'export.ready' ||
        event === 'export.failed'
      ) {
        items.push({ ...recentUpdateFields(row), event });
      }
    }
    return items.slice(0, recentUpdateLimit);
  }

  private studentRecentUpdates(caller: Me): StudentHome['recent_updates'] {
    const items: StudentHome['recent_updates'] = [];
    for (const row of this.recentNotifications(caller)) {
      const event = row.event;
      if (
        event === 'join_request.accepted' ||
        event === 'join_request.declined' ||
        event === 'relationship.ended' ||
        event === 'group.archived' ||
        event === 'issue.withdrawn' ||
        event === 'export.ready' ||
        event === 'export.failed'
      ) {
        items.push({ ...recentUpdateFields(row), event });
      }
    }
    return items.slice(0, recentUpdateLimit);
  }

  private lessonInFilter(item: CalendarItem, filter: HomeFilter): boolean {
    const relationshipId = this.lessonRelationships.get(item);
    return filter.relationshipId === null || relationshipId === undefined || relationshipId === filter.relationshipId;
  }

  private lessonFinance(id: string, caller: Me | undefined): Response {
    if (caller === undefined) return refusal(401, 'unauthenticated');
    const item = this.lessons.get(id);
    const lesson =
      item === undefined
        ? this.calendarItems.get(caller.id)?.find((candidate) => candidate.id === id)
        : item.members.includes(caller.id)
          ? item.detail
          : undefined;
    if (lesson === undefined) return refusal(404, 'not_found');
    const result: components['schemas']['FinanceLesson'] = {
      price_override: null,
      free: false,
      price_editable: lesson.status !== 'cancelled',
      attendance: [],
      fineable_lessons: [],
    };
    return json(200, result);
  }

  private async answerLesson(request: Request, route: string, caller: Me | undefined): Promise<Response> {
    if (caller === undefined) return refusal(401, 'unauthenticated');
    const [id = '', action] = route.split('/');
    const noteWrite = request.method === 'PUT' && action === 'private-note';
    const body: unknown = noteWrite ? await request.json() : null;
    const note = typeof body === 'object' && body !== null && 'note' in body ? body.note : undefined;
    if (noteWrite && (typeof note !== 'string' || Array.from(note).length > 2000)) {
      return fieldRefusal('body.note', 'invalid');
    }
    const lesson = this.lessons.get(id);
    if (lesson?.members.includes(caller.id) !== true) {
      return refusal(404, 'not_found');
    }
    if (request.method === 'GET' && action === undefined) {
      this.lessonDetailReads.set(id, this.lessonReads(id) + 1);
      return json(200, { ...lesson.detail, private_note: caller.role === 'tutor' ? lesson.detail.private_note : null });
    }
    if (
      !noteWrite &&
      (request.method !== 'POST' || (action !== 'join' && action !== 'end' && action !== 'restart-room'))
    ) {
      return refusal(405, 'method_not_allowed');
    }
    this.lessonWriteReceived();
    await this.lessonWriteGate;
    const planned = this.refusedLessonWrite;
    this.refusedLessonWrite = null;
    if (planned !== null) {
      return planned.retryAfterSeconds === null
        ? refusal(planned.status, planned.code)
        : refusalRetryingAfter(planned.status, planned.code, planned.retryAfterSeconds);
    }
    if (typeof note === 'string') {
      const current = this.lessons.get(id);
      const kind = current?.detail.audience.label_kind;
      if (current === undefined || kind === 'removed_student' || kind === 'former_student')
        return refusal(404, 'not_found');
      if (Array.from(note).some((char) => char !== '\n' && char !== '\t' && /\p{Cc}/u.test(char))) {
        return fieldRefusal('body.note', 'invalid');
      }
      this.lessons.set(id, { ...current, detail: { ...current.detail, private_note: note } });
      return new Response(null, { status: 204 });
    }
    return action === 'end' ? this.endLesson(id) : this.openFakeRoom(id);
  }

  private endLesson(id: string): Response {
    this.changeLesson(id, { status: 'ended', room_open: false, took_place: true });
    return json(200, this.lessons.get(id)?.detail);
  }

  private openFakeRoom(id: string): Response {
    this.changeLesson(id, { status: 'live', room_open: true, took_place: true });
    this.roomGeneration += 1;
    const lesson = this.lessons.get(id);
    const url = this.nextRoomAddress ?? `https://room.example/${id}/${String(this.roomGeneration)}`;
    this.nextRoomAddress = null;
    return json(200, {
      url,
      embed_allowed: (lesson?.detail.embed_allowed ?? false) && !this.embeddingRefused.has(id),
    });
  }

  private async readCalendar(token: string, query: URLSearchParams): Promise<Response> {
    const refused = this.refusedToken(token);
    this.calendarReadReceived();
    await this.calendarReadGate;
    if (refused !== null) {
      return refused;
    }
    if (this.failingCalendarReads > 0) {
      this.failingCalendarReads -= 1;
      return refusal(503, 'service_unavailable');
    }
    const accountId = this.sessionOf(token)?.accountId ?? '';
    const caller = [...this.accounts.values()].find((account) => account.me.id === accountId);
    if (caller?.me.role === 'tutor' && query.has('tutor')) {
      return fieldRefusal('query.tutor', 'not_allowed');
    }
    const from = Date.parse(query.get('from') ?? '');
    const to = Date.parse(query.get('to') ?? '');
    if (Number.isNaN(from) || Number.isNaN(to)) {
      return refusal(422, 'validation_failed');
    }
    if (to <= from) {
      return fieldRefusal('query.to', 'invalid');
    }
    if (to - from > calendarMaxRangeMilliseconds) {
      return fieldRefusal('query.to', 'too_long');
    }
    const items = (this.calendarItems.get(accountId) ?? [])
      .filter((item) => Date.parse(item.ends_at) > from && Date.parse(item.starts_at) < to)
      .sort((left, right) => Date.parse(left.starts_at) - Date.parse(right.starts_at));
    return json(200, { items, truncated: false });
  }

  private readTemplate(caller: Me, id: string): Response {
    if (caller.role !== 'tutor') {
      return refusal(404, 'not_found');
    }
    if (this.failingTemplateReads > 0) {
      this.failingTemplateReads -= 1;
      return refusal(503, 'service_unavailable');
    }
    const template = this.library.template(caller.id, id);
    return template === null ? refusal(404, 'not_found') : json(200, template);
  }

  private templateCountOf(tutorId: string): number {
    return (this.templateCounts.get(tutorId) ?? 0) + this.library.liveTemplateCount(tutorId);
  }

  private groupCandidate(tutorId: string, relationshipId: string): GroupCandidate | null {
    const found = this.cards.get(relationshipId);
    if (found?.tutorId !== tutorId) {
      return null;
    }
    return {
      active: found.card.state === 'active',
      displayName: found.card.display_name,
      name: found.card.account?.name ?? found.card.display_name,
      avatarId: found.card.account?.avatar_id ?? null,
    };
  }

  private async uploadToLibrary(request: Request, caller: Me, upload: UploadTransfer | undefined): Promise<Response> {
    request.signal.throwIfAborted();
    if (caller.role !== 'tutor') {
      return refusal(404, 'not_found');
    }
    if (caller.state !== 'active') {
      return refusal(403, 'email_not_verified');
    }
    const body = upload?.body ?? (await request.formData());
    const file = body.get('file');
    if (file === null || typeof file === 'string') {
      return fieldRefusal('body.file', 'required');
    }
    const refused = this.libraryUploadRefusals.shift();
    if (refused !== undefined) {
      return refused;
    }
    upload?.progress(file.size, file.size);
    this.libraryUploads += 1;
    return json(201, {
      id: `00000000-0000-4000-9000-${String(this.libraryUploads).padStart(12, '0')}`,
      filename: file.name,
      media_type: file.type,
      size_bytes: file.size,
    });
  }

  private async answerPreferences(request: Request, token: string): Promise<Response> {
    const refused = this.refusedToken(token);
    if (refused !== null) {
      return refused;
    }
    const accountId = this.sessionOf(token)?.accountId ?? '';
    const caller = [...this.accounts.values()].find((account) => account.me.id === accountId);
    if (caller === undefined) {
      return refusal(401, 'unauthenticated');
    }
    const groups = emailGroupsOf[caller.me.role];
    if (request.method === 'PUT') {
      if (this.failingPreferenceSaves > 0) {
        this.failingPreferenceSaves -= 1;
        return refusal(503, 'service_unavailable');
      }
      const requested = requestedPreferences(await request.json());
      if (requested === null || requested.some((preference) => !groups.includes(preference.group))) {
        return refusal(422, 'validation_failed');
      }
      for (const preference of requested) {
        this.setEmailGroup(accountId, preference.group, preference.enabled);
      }
    } else if (request.method !== 'GET') {
      return refusal(405, 'method_not_allowed');
    }
    return json(200, {
      groups: groups.map((group) => ({ group, enabled: this.emailEnabledFor(accountId, group) })),
      student_low_balance_available: false,
    });
  }

  private answerUnsubscribe(request: Request, path: string): Response {
    const grant = this.unsubscribeGrants.get(new URL(request.url).searchParams.get('token') ?? '');
    const owner = [...this.accounts.values()].find((account) => account.me.id === grant?.accountId);
    if (grant === undefined || owner === undefined || owner.blocked) {
      return refusal(422, 'token_invalid');
    }
    if (path === unsubscribePreviewPath && request.method === 'GET') {
      return json(200, { group: grant.group });
    }
    if (path === unsubscribePath && request.method === 'POST') {
      if (this.failingUnsubscribes > 0) {
        this.failingUnsubscribes -= 1;
        return refusal(503, 'service_unavailable');
      }
      this.setEmailGroup(grant.accountId, grant.group, false);
      return new Response(null, { status: 204 });
    }
    return refusal(405, 'method_not_allowed');
  }

  private emailEnabledFor(accountId: string, group: EmailGroup): boolean {
    return this.emailPreferences.get(accountId)?.get(group) ?? group !== 'morning_summary';
  }

  private setEmailGroup(accountId: string, group: EmailGroup, enabled: boolean): void {
    const preferences = this.emailPreferences.get(accountId) ?? new Map<EmailGroup, boolean>();
    preferences.set(group, enabled);
    this.emailPreferences.set(accountId, preferences);
  }

  private async writeAccount(token: string, request: Request): Promise<Response> {
    const accountId = this.sessionOf(token)?.accountId ?? null;
    const body: unknown = await request.clone().json();
    const language = typeof body === 'object' && body !== null && 'language' in body ? body.language : null;
    this.writtenAccounts.push({ accountId, language: typeof language === 'string' ? language : null });
    this.accountWriteReceived();
    await this.accountWriteGate;
    const answer = await this.readAccount(token, request.signal);
    this.answeredAccountWrites += 1;
    return answer;
  }

  private async readAccount(token: string, signal: AbortSignal): Promise<Response> {
    const answer = this.failingAccountReads > 0 ? this.failAccountRead() : this.answerMe(token);
    this.accountReadReceived();
    await this.accountReadGate;
    return this.accountBodies === null ? answer : this.accountBodies.response(answer, signal);
  }

  private failAccountRead(): Response {
    this.failingAccountReads -= 1;
    return refusal(503, 'service_unavailable');
  }

  private answerMe(token: string): Response {
    const refused = this.refusedToken(token);
    if (refused !== null) {
      return refused;
    }
    const session = this.sessionOf(token);
    const account = [...this.accounts.values()].find((candidate) => candidate.me.id === session?.accountId);
    if (account?.blocked === true) return refusal(403, 'account_blocked');
    return account === undefined ? refusal(401, 'unauthenticated') : json(200, account.me);
  }

  private refusedToken(token: string): Response | null {
    const access = this.tokens.get(token);
    const session = this.sessionOf(token);
    if (access === undefined || session === undefined || session.revoked) {
      return refusal(401, 'unauthenticated');
    }
    if (this.nowSeconds - access.issuedAt >= accessTokenSeconds) {
      return refusal(401, 'token_expired');
    }
    return null;
  }

  private sessionOf(token: string): FakeSession | undefined {
    const access = this.tokens.get(token);
    return access === undefined ? undefined : this.sessions.get(access.sessionId);
  }

  private issue(sessionId: number): string {
    this.issued += 1;
    const claims = btoa(JSON.stringify({ sid: sessionId.toString(16).padStart(32, '0') })).replace(/=+$/u, '');
    const token = `fake-access-${String(this.issued)}.${claims}.test`;
    this.tokens.set(token, { sessionId, issuedAt: this.nowSeconds });
    return token;
  }
}

export interface FakeGroupSeedRequest {
  readonly name: string;
  readonly colour?: FakeGroupSeed['colour'];
  readonly members?: readonly string[];
  readonly relationshipIds?: readonly string[];
  readonly futureLessonCount?: number;
  readonly hasOpenSeries?: boolean;
  readonly archived?: boolean;
}

export interface SeededFakeGroup {
  readonly groupId: string;
  readonly relationshipIds: readonly string[];
}

export interface PausedAnswers {
  readonly resume: () => void;
  readonly answered: Promise<void>;
}

export interface FakeAccountWrite {
  readonly accountId: string | null;
  readonly language: string | null;
}

export interface HeldRead extends PausedReads {
  readonly consumed: Promise<void>;
}

function jsonReportingConsumption(body: unknown, consumed: () => void): Response {
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  const stream = new ReadableStream<Uint8Array>({
    start: (controller): void => {
      controller.enqueue(bytes);
    },
    pull: (controller): void => {
      controller.close();
      consumed();
    },
  });
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'application/json' } });
}

export interface PausedReads {
  readonly resume: () => void;
  readonly received: Promise<void>;
}

export function memoryLocks(): LockManagerLike {
  const queues = new Map<string, Promise<void>>();
  return {
    request: <Result>(name: string, callback: () => Promise<Result>): Promise<Result> => {
      const previous = queues.get(name) ?? Promise.resolve();
      const run = previous.then(callback);
      queues.set(
        name,
        run.then(
          () => undefined,
          () => undefined,
        ),
      );
      return run;
    },
  };
}

export function unsharedLocks(): LockManagerLike {
  return { request: <Result>(_name: string, callback: () => Promise<Result>): Promise<Result> => callback() };
}

export interface ManualScheduler extends Scheduler {
  readonly runAll: () => void;
  readonly nextSchedule: () => Promise<number>;
  readonly pass: (milliseconds: number) => void;
  readonly pendingDelays: () => readonly number[];
  readonly suspend: (milliseconds: number) => void;
}

export function manualScheduler(): ManualScheduler {
  const tasks = new Map<() => void, number>();
  const waiting: ((milliseconds: number) => void)[] = [];
  let elapsed = 0;
  let suspended = 0;

  function earliestDueBy(limit: number): (() => void) | null {
    let earliest: { readonly task: () => void; readonly due: number } | null = null;
    for (const [task, due] of tasks) {
      if (due <= limit && (earliest === null || due < earliest.due)) {
        earliest = { task, due };
      }
    }
    if (earliest === null) {
      return null;
    }
    elapsed = earliest.due;
    tasks.delete(earliest.task);
    return earliest.task;
  }

  return {
    wallClock: () => elapsed + suspended,
    suspend: (milliseconds): void => {
      suspended += milliseconds;
    },
    pass: (milliseconds): void => {
      const target = elapsed + milliseconds;
      for (let task = earliestDueBy(target); task !== null; task = earliestDueBy(target)) {
        task();
      }
      elapsed = target;
    },
    pendingDelays: () => [...tasks.values()].map((due) => due - elapsed).sort((left, right) => left - right),
    schedule: (milliseconds, task) => {
      const scheduled = (): void => {
        task();
      };
      tasks.set(scheduled, elapsed + milliseconds);
      for (const notify of waiting.splice(0)) {
        notify(milliseconds);
      }
      return (): void => {
        tasks.delete(scheduled);
      };
    },
    nextSchedule: () =>
      new Promise<number>((resolve) => {
        waiting.push(resolve);
      }),
    runAll: (): void => {
      const due = [...tasks.keys()];
      tasks.clear();
      for (const task of due) {
        task();
      }
    },
  };
}
