import { retryAfterSeconds } from '../../components/ui/Form.tsx';
import { type ApiClient, type ApiError, apiErrorFrom, asApiError } from '../../lib/api/client.ts';
import type { components } from '../../lib/api/schema.ts';
import type { BlockType, TemplateBlockInput } from '../builder/blocks.ts';

export type BankNode = components['schemas']['BankNode'];
export type BankNodeName = components['schemas']['BankNodeName'];
export type SharedTask = components['schemas']['BankSharedTask'];
export type OwnTask = components['schemas']['BankTask'];
export type StructureLine = components['schemas']['BankStructureLine'];
export type SolutionBlock = components['schemas']['BankSolutionBlock'];
export type CheckResult = components['schemas']['BankCheckResult']['result'];

export type BankKind = 'shared' | 'own';

export const bankKinds: readonly BankKind[] = ['shared', 'own'];

export function isBankKind(value: string | null): value is BankKind {
  return bankKinds.some((kind) => kind === value);
}

export function bankAddress(bank: BankKind): string {
  return bank === 'shared' ? '/bank' : '/bank?bank=own';
}

export const newOwnTaskAddress = '/bank/tasks/new';

export function ownTaskAddress(id: string): string {
  return `/bank/tasks/${id}`;
}

export const bankNodesKey: readonly unknown[] = ['bank', 'nodes'];

export function examStructureKey(examId: string, subjectId: string): readonly unknown[] {
  return ['bank', 'exam-structure', examId, subjectId];
}

export function ownTaskKey(id: string): readonly unknown[] {
  return ['bank', 'own-task', id];
}

export class BankRefusal extends Error {
  readonly error: ApiError;
  readonly retryAfter: number | null;

  constructor(error: ApiError, retryAfter: number | null) {
    super(error.message);
    this.name = 'BankRefusal';
    this.error = error;
    this.retryAfter = retryAfter;
  }
}

export function asBankRefusal(thrown: unknown): BankRefusal {
  return thrown instanceof BankRefusal ? thrown : new BankRefusal(asApiError(thrown), null);
}

function refusal(response: Response, received: unknown): BankRefusal {
  return new BankRefusal(apiErrorFrom(response.status, received), retryAfterSeconds(response));
}

export async function fetchNodes(client: ApiClient, signal: AbortSignal): Promise<readonly BankNode[]> {
  const { data, error, response } = await client.GET('/api/v1/bank/nodes', { signal });
  if (data === undefined) throw refusal(response, error);
  return data.nodes;
}

export async function fetchExamStructure(
  client: ApiClient,
  examId: string,
  subjectId: string,
  signal: AbortSignal,
): Promise<readonly StructureLine[]> {
  const { data, error, response } = await client.GET('/api/v1/bank/exam-structures', {
    params: { query: { exam_id: examId, subject_id: subjectId } },
    signal,
  });
  if (data === undefined) throw refusal(response, error);
  return data.lines;
}

export interface SearchFilters {
  readonly collection: 'fipi' | 'ovc' | 'pending' | null;
  readonly first: 'fipi' | 'ovc' | null;
  readonly subjectId: string | null;
  readonly examId: string | null;
  readonly sectionId: string | null;
  readonly topicId: string | null;
  readonly part: number | null;
  readonly line: number | null;
  readonly blockType: BlockType | null;
  readonly query: string;
}

export const noFilters: SearchFilters = {
  collection: null,
  first: null,
  subjectId: null,
  examId: null,
  sectionId: null,
  topicId: null,
  part: null,
  line: null,
  blockType: null,
  query: '',
};

export function visibleFilters(bank: BankKind, filters: SearchFilters): SearchFilters {
  return bank === 'shared' ? filters : { ...filters, collection: null, first: null };
}

export function applyVisibleFilters(bank: BankKind, next: SearchFilters, previous: SearchFilters): SearchFilters {
  return bank === 'shared' ? { ...next } : { ...next, collection: previous.collection, first: previous.first };
}

export function sameFilters(first: SearchFilters, second: SearchFilters): boolean {
  return (
    first.collection === second.collection &&
    first.first === second.first &&
    first.subjectId === second.subjectId &&
    first.examId === second.examId &&
    first.sectionId === second.sectionId &&
    first.topicId === second.topicId &&
    first.part === second.part &&
    first.line === second.line &&
    first.blockType === second.blockType &&
    first.query.trim() === second.query.trim()
  );
}

type SearchBody = components['schemas']['BankSharedSearch'];

function searchBody(filters: SearchFilters, cursor: string | null): SearchBody {
  const query = filters.query.trim();
  return {
    ...(filters.subjectId === null ? {} : { subject_id: filters.subjectId }),
    ...(filters.examId === null ? {} : { exam_id: filters.examId }),
    ...(filters.sectionId === null ? {} : { section_id: filters.sectionId }),
    ...(filters.topicId === null ? {} : { topic_id: filters.topicId }),
    ...(filters.part === null ? {} : { part: filters.part }),
    ...(filters.line === null ? {} : { line: filters.line }),
    ...(filters.blockType === null ? {} : { block_type: filters.blockType }),
    ...(query === '' ? {} : { q: query }),
    ...(cursor === null ? {} : { cursor }),
  };
}

export type BankTask = SharedTask | OwnTask;

export interface SearchPage {
  readonly tasks: readonly BankTask[];
  readonly nextCursor: string | null;
  readonly total: number;
}

export async function searchBank(
  client: ApiClient,
  bank: BankKind,
  filters: SearchFilters,
  cursor: string | null,
  signal: AbortSignal,
): Promise<SearchPage> {
  const common = searchBody(filters, cursor);
  if (bank === 'shared') {
    const body = {
      ...common,
      ...(filters.collection === null ? {} : { collection: filters.collection }),
      ...(filters.first === null ? {} : { first: filters.first }),
    };
    const { data, error, response } = await client.POST('/api/v1/bank/shared/search', { body, signal });
    if (data === undefined) throw refusal(response, error);
    return { tasks: data.items, nextCursor: data.next_cursor, total: data.total };
  }
  const { data, error, response } = await client.POST('/api/v1/bank/own/search', { body: common, signal });
  if (data === undefined) throw refusal(response, error);
  return { tasks: data.items, nextCursor: data.next_cursor, total: data.total };
}

export async function checkAnswer(
  client: ApiClient,
  taskId: string,
  blockId: string,
  answer: { readonly parts: readonly string[] } | { readonly optionIds: readonly string[] } | { readonly text: string },
): Promise<CheckResult> {
  const { data, error, response } = await client.POST('/api/v1/bank/shared/tasks/{id}/check', {
    params: { path: { id: taskId } },
    body:
      'parts' in answer
        ? { block_id: blockId, parts: [...answer.parts] }
        : 'optionIds' in answer
          ? { block_id: blockId, option_ids: [...answer.optionIds] }
          : { block_id: blockId, text: answer.text },
  });
  if (data === undefined) throw refusal(response, error);
  return data.result;
}

export async function fetchSolution(client: ApiClient, taskId: string): Promise<readonly SolutionBlock[]> {
  const { data, error, response } = await client.GET('/api/v1/bank/shared/tasks/{id}/solution', {
    params: { path: { id: taskId } },
  });
  if (data === undefined) throw refusal(response, error);
  return data.blocks;
}

export async function fetchOwnTask(client: ApiClient, id: string, signal: AbortSignal): Promise<OwnTask> {
  const { data, error, response } = await client.GET('/api/v1/bank/own/tasks/{id}', {
    params: { path: { id } },
    signal,
  });
  if (data === undefined) throw refusal(response, error);
  return data;
}

export interface TaskPlace {
  readonly subjectId: string;
  readonly sectionId: string;
  readonly topicId: string;
  readonly examId: string | null;
  readonly part: number | null;
  readonly line: number | null;
}

export interface TaskDraft {
  readonly title: string;
  readonly folderId: string | null;
  readonly place: TaskPlace;
  readonly blocks: readonly TemplateBlockInput[];
}

function draftBody(draft: TaskDraft): components['schemas']['NewBankTask'] {
  return {
    title: draft.title,
    folder_id: draft.folderId,
    subject_id: draft.place.subjectId,
    section_id: draft.place.sectionId,
    topic_id: draft.place.topicId,
    exam_id: draft.place.examId,
    part: draft.place.part,
    line: draft.place.line,
    blocks: [...draft.blocks],
  };
}

export type SaveAnswer =
  | { readonly kind: 'saved'; readonly task: OwnTask }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'refused'; readonly refusal: BankRefusal };

function refusedSave(response: Response, received: unknown): SaveAnswer {
  if (response.status === 409) {
    return { kind: 'conflict' };
  }
  return { kind: 'refused', refusal: refusal(response, received) };
}

export async function createOwnTask(client: ApiClient, draft: TaskDraft, key: string): Promise<SaveAnswer> {
  try {
    const { data, error, response } = await client.POST('/api/v1/bank/own/tasks', {
      params: { header: { 'Idempotency-Key': key } },
      body: draftBody(draft),
    });
    return data === undefined ? refusedSave(response, error) : { kind: 'saved', task: data };
  } catch (thrown: unknown) {
    return { kind: 'refused', refusal: asBankRefusal(thrown) };
  }
}

export async function saveOwnTask(
  client: ApiClient,
  id: string,
  draft: TaskDraft,
  version: number,
  saveId: string,
): Promise<SaveAnswer> {
  try {
    const { data, error, response } = await client.PUT('/api/v1/bank/own/tasks/{id}', {
      params: { path: { id } },
      body: { ...draftBody(draft), version, save_id: saveId },
    });
    return data === undefined ? refusedSave(response, error) : { kind: 'saved', task: data };
  } catch (thrown: unknown) {
    return { kind: 'refused', refusal: asBankRefusal(thrown) };
  }
}

export type BasketEntry = components['schemas']['BankBasketEntry'];
export type BuiltTemplate = components['schemas']['BankBuildResult'];
export type DrawRow = components['schemas']['BankDrawRow'];

export interface Basket {
  readonly entries: readonly BasketEntry[];
  readonly dropped: number;
}

export const basketKey: readonly unknown[] = ['bank', 'basket'];

export function basketAddress(bank: BankKind): string {
  return bank === 'shared' ? '/bank/basket' : '/bank/basket?bank=own';
}

export const basketLimit = 100;

export async function fetchBasket(client: ApiClient, signal: AbortSignal): Promise<Basket> {
  const { data, error, response } = await client.GET('/api/v1/bank/basket', { signal });
  if (data === undefined) throw refusal(response, error);
  return { entries: data.entries, dropped: data.dropped };
}

export async function addToBasket(client: ApiClient, bank: BankKind, taskId: string): Promise<BasketEntry> {
  const { data, error, response } = await client.POST('/api/v1/bank/basket', { body: { bank, task_id: taskId } });
  if (data === undefined) throw refusal(response, error);
  return data;
}

export async function removeFromBasket(client: ApiClient, entryId: string): Promise<void> {
  const { error, response } = await client.DELETE('/api/v1/bank/basket/{entry_id}', {
    params: { path: { entry_id: entryId } },
  });
  if (!response.ok) throw refusal(response, error);
}

export async function clearBasket(client: ApiClient): Promise<void> {
  const { error, response } = await client.DELETE('/api/v1/bank/basket');
  if (!response.ok) throw refusal(response, error);
}

export async function reorderBasket(client: ApiClient, entryIds: readonly string[]): Promise<Basket> {
  const { data, error, response } = await client.PATCH('/api/v1/bank/basket', {
    body: { entry_ids: [...entryIds] },
  });
  if (data === undefined) throw refusal(response, error);
  return { entries: data.entries, dropped: data.dropped };
}

export type BuildRequest =
  | { readonly mode: 'basket'; readonly entryIds: readonly string[] }
  | { readonly mode: 'draw'; readonly rows: readonly DrawRow[] }
  | { readonly mode: 'full'; readonly examId: string; readonly subjectId: string };

function buildBody(request: BuildRequest): components['schemas']['BankBuild'] {
  switch (request.mode) {
    case 'basket':
      return { mode: 'basket', entry_ids: [...request.entryIds] };
    case 'draw':
      return { mode: 'draw', rows: [...request.rows] };
    case 'full':
      return { mode: 'full', exam_id: request.examId, subject_id: request.subjectId };
  }
}

export async function buildVariant(client: ApiClient, request: BuildRequest, key: string): Promise<BuiltTemplate> {
  const { data, error, response } = await client.POST('/api/v1/bank/basket/build', {
    params: { header: { 'Idempotency-Key': key } },
    body: buildBody(request),
  });
  if (data === undefined) throw refusal(response, error);
  return data;
}

export async function copySharedTask(client: ApiClient, taskId: string): Promise<OwnTask> {
  const { data, error, response } = await client.POST('/api/v1/bank/shared/tasks/{id}/copy', {
    params: { path: { id: taskId } },
    body: { folder_id: null, bookmark: true },
  });
  if (data === undefined) throw refusal(response, error);
  return data;
}

export type Bookmark = components['schemas']['BankBookmark'];

export async function removeBookmark(client: ApiClient, id: string, bookmark: Bookmark): Promise<void> {
  const { response, error } = await client.DELETE('/api/v1/bank/shared/tasks/{id}/bookmark/{copy_id}/{version}', {
    params: { path: { id, copy_id: bookmark.id, version: bookmark.version } },
  });
  if (!response.ok) throw refusal(response, error);
}

export interface BlockToBank {
  readonly title: string;
  readonly place: TaskPlace;
}

export async function saveBlockToBank(
  client: ApiClient,
  templateId: string,
  blockId: string,
  request: BlockToBank,
): Promise<OwnTask> {
  const { data, error, response } = await client.POST('/api/v1/bank/templates/{id}/blocks/{block_id}/save-to-bank', {
    params: { path: { id: templateId, block_id: blockId } },
    body: {
      title: request.title,
      folder_id: null,
      subject_id: request.place.subjectId,
      section_id: request.place.sectionId,
      topic_id: request.place.topicId,
      exam_id: request.place.examId,
      part: request.place.part,
      line: request.place.line,
    },
  });
  if (data === undefined) throw refusal(response, error);
  return data;
}

export type PickedTemplate = components['schemas']['Template'];

export interface BankPick {
  readonly bank: BankKind;
  readonly taskId: string;
}

export const picksLimit = 20;

export type PicksAnswer =
  | { readonly kind: 'added'; readonly template: PickedTemplate }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'refused'; readonly refusal: BankRefusal };

export async function addBankPicks(
  client: ApiClient,
  templateId: string,
  version: number,
  picks: readonly BankPick[],
): Promise<PicksAnswer> {
  try {
    const { data, error, response } = await client.POST('/api/v1/bank/templates/{id}/bank-picks', {
      params: { path: { id: templateId } },
      body: { version, picks: picks.map((pick) => ({ bank: pick.bank, task_id: pick.taskId })) },
    });
    if (data !== undefined) {
      return { kind: 'added', template: data };
    }
    return response.status === 409 ? { kind: 'conflict' } : { kind: 'refused', refusal: refusal(response, error) };
  } catch (thrown: unknown) {
    return { kind: 'refused', refusal: asBankRefusal(thrown) };
  }
}

export function bankWarningKey(templateId: string): readonly unknown[] {
  return ['bank', 'warning', templateId];
}

export async function fetchBankWarning(
  client: ApiClient,
  templateId: string,
  signal: AbortSignal,
): Promise<readonly string[]> {
  const { data, error, response } = await client.GET('/api/v1/bank/templates/{id}/bank-warning', {
    params: { path: { id: templateId } },
    signal,
  });
  if (data === undefined) throw refusal(response, error);
  return data.block_ids;
}
