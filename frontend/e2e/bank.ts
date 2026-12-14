import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { type TestAccount, testNetAddress } from './accounts.ts';
import type { BankAdminResult, Deployment } from './deployment.ts';
import { testControl } from './fixtures.ts';
import { accessToken } from './tutoring.ts';

export interface SeededNode {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
}

export interface SeededTask {
  readonly key: string;
  readonly prompt: string;
  readonly right: string;
  readonly wrong: string;
  readonly explanation: string;
  readonly line: number;
}

export interface SharedBank {
  readonly subject: SeededNode;
  readonly exam: SeededNode;
  readonly section: SeededNode;
  readonly topic: SeededNode;
  readonly sourceName: string;
  readonly choice: SeededTask;
  readonly vanishing: SeededTask;
  readonly fillerCount: number;
}

const choiceLine = 3;
const vanishingLine = 7;
const fillerLine = 1;
const fillerCount = 21;

interface NodeRow {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
}

async function send(
  deployment: Deployment,
  account: TestAccount,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  expected: number,
  body?: unknown,
): Promise<unknown> {
  const response = await fetch(`${deployment.apiUrl}/api/v1${path}`, {
    signal: AbortSignal.timeout(10_000),
    method,
    headers: {
      'Content-Type': 'application/json',
      Origin: deployment.origin,
      'X-Forwarded-For': testNetAddress(),
      Authorization: `Bearer ${await accessToken(deployment, account)}`,
      ...(method === 'POST' ? { 'Idempotency-Key': randomUUID() } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (response.status !== expected) {
    throw new Error(`${method} ${path} answered ${String(response.status)}`);
  }
  const text = await response.text();
  return text === '' ? null : (JSON.parse(text) as unknown);
}

function record(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${what} is not an object`);
  }
  return Object.fromEntries(Object.entries(value));
}

function textOf(value: unknown, name: string): string {
  const found = record(value, 'the answer')[name];
  if (typeof found !== 'string') {
    throw new Error(`${name} is not a string`);
  }
  return found;
}

function listOf(value: unknown, name: string): readonly unknown[] {
  const found: unknown = record(value, 'the answer')[name];
  if (!Array.isArray(found)) {
    throw new Error(`${name} is not a list`);
  }
  return found;
}

function optionalTextOf(value: unknown, name: string): string | null {
  const found = record(value, 'the answer')[name];
  return typeof found === 'string' ? found : null;
}

function numberOf(value: unknown, name: string): number {
  const found = record(value, 'the answer')[name];
  if (typeof found !== 'number') {
    throw new Error(`${name} is not a number`);
  }
  return found;
}

async function nodeRows(deployment: Deployment, account: TestAccount): Promise<readonly NodeRow[]> {
  const answer = record(await send(deployment, account, 'GET', '/bank/nodes', 200), 'the node list');
  const nodes = answer.nodes;
  if (!Array.isArray(nodes)) {
    throw new Error('the node list has no nodes');
  }
  return nodes.map((node: unknown) => ({
    id: textOf(node, 'id'),
    kind: textOf(node, 'kind'),
    name: textOf(node, 'name'),
  }));
}

async function nodeNamed(
  deployment: Deployment,
  account: TestAccount,
  kind: string,
  name: string,
  slug: string,
): Promise<SeededNode> {
  const found = (await nodeRows(deployment, account)).find((node) => node.kind === kind && node.name === name);
  if (found === undefined) {
    throw new Error(`the ${kind} node was not added`);
  }
  return { id: found.id, name: found.name, slug };
}

async function addNode(
  deployment: Deployment,
  account: TestAccount,
  kind: 'subject' | 'exam' | 'section' | 'topic',
  name: string,
  parent: SeededNode | null,
): Promise<SeededNode> {
  const slug = `${kind}-${randomBytes(6).toString('hex')}`;
  deployment.administer([
    'bank',
    'nodes',
    'add',
    '--kind',
    kind,
    ...(parent === null ? [] : ['--parent', parent.id]),
    '--slug',
    slug,
    '--name-ru',
    name,
    '--name-en',
    name,
  ]);
  return nodeNamed(deployment, account, kind, name, slug);
}

function choiceTask(suffix: string, keyLabel: string, label: string, line: number): SeededTask {
  return {
    key: `${keyLabel}-${suffix}`,
    prompt: `Какой органоид вырабатывает энергию, вопрос ${label} ${suffix}?`,
    right: `Митохондрия ${label}`,
    wrong: `Рибосома ${label}`,
    explanation: `Энергию клетки вырабатывают митохондрии, пояснение ${label} ${suffix}.`,
    line,
  };
}

type ChoiceFiles = 'picture' | 'resources' | 'none';

export const sharedDocumentText = 'OVC: 2, 4, 8, 16.';

function sampleWav(): Buffer {
  const sampleRate = 8000;
  const samples = sampleRate / 2;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  for (let index = 0; index < samples; index++) {
    wav.writeInt16LE(Math.round(1000 * Math.sin((2 * Math.PI * 440 * index) / sampleRate)), 44 + index * 2);
  }
  return wav;
}

function choiceLineOf(
  task: SeededTask,
  place: Record<string, unknown>,
  files: ChoiceFiles = 'none',
): Record<string, unknown> {
  return {
    ...place,
    source_key: task.key,
    line: task.line,
    blocks: [
      {
        id: randomUUID(),
        type: 'single_choice',
        prompt: task.prompt,
        ...(files === 'picture' ? { image_ids: [{ picture: ownPictureName }] } : {}),
        ...(files === 'resources' ? { resources: ['source.txt', 'sample.wav'] } : {}),
        points: 1,
        explanation: task.explanation,
        options: [
          { id: randomUUID(), text: task.right, correct: true },
          { id: randomUUID(), text: task.wrong, correct: false },
        ],
      },
    ],
  };
}

function fillerLineOf(index: number, suffix: string, place: Record<string, unknown>): Record<string, unknown> {
  return {
    ...place,
    source_key: `filler-${String(index)}-${suffix}`,
    line: fillerLine,
    blocks: [
      {
        id: randomUUID(),
        type: 'short_text',
        prompt: `Назовите органоид номер ${String(index)}, набор ${suffix}.`,
        points: 1,
        accepted_answers: ['ядро'],
      },
    ],
  };
}

type PictureFixtureStage = 'before_import' | 'import' | 'worker_tick' | 'after_tick' | 'publish';

interface PictureFixtureEvidence {
  readonly stage: PictureFixtureStage;
  readonly counters: Readonly<Record<string, number>>;
}

function pictureFixtureFailure(
  stage: PictureFixtureStage,
  category:
    | BankAdminResult['failure']
    | 'import_incomplete'
    | 'picture_import_incomplete'
    | 'worker_tick_failed'
    | 'publication_incomplete',
  evidence: readonly PictureFixtureEvidence[],
): Error {
  return new Error(`shared-picture fixture prerequisite failed: ${JSON.stringify({ stage, category, evidence })}`);
}

function pictureFixtureCommand(
  deployment: Deployment,
  stage: PictureFixtureStage,
  args: readonly string[],
  evidence: PictureFixtureEvidence[],
): Readonly<Record<string, number>> {
  const result = deployment.administerBank(args);
  evidence.push({ stage, counters: result.counters });
  if (!result.ok) {
    throw pictureFixtureFailure(stage, result.failure, evidence);
  }
  return result.counters;
}

async function importSharedPictures(
  deployment: Deployment,
  file: string,
  expectedTasks: number,
  expectedFiles: number,
  evidence: PictureFixtureEvidence[],
): Promise<void> {
  pictureFixtureCommand(deployment, 'before_import', ['bank', 'status'], evidence);
  const imported = pictureFixtureCommand(deployment, 'import', ['bank', 'import', file], evidence);
  if (
    imported.imported !== expectedTasks ||
    imported.updated !== 0 ||
    imported.unchanged !== 0 ||
    imported.skipped !== 0
  ) {
    throw pictureFixtureFailure('import', 'import_incomplete', evidence);
  }
  if (imported.pictures_staged !== expectedFiles) {
    throw pictureFixtureFailure('import', 'picture_import_incomplete', evidence);
  }
  const control = testControl(deployment);
  try {
    await control.advance(60);
    await control.tick();
  } catch {
    throw pictureFixtureFailure('worker_tick', 'worker_tick_failed', evidence);
  }
  pictureFixtureCommand(deployment, 'after_tick', ['bank', 'status'], evidence);
}

export async function seedSharedBank(
  deployment: Deployment,
  operator: TestAccount,
  files: ChoiceFiles = 'none',
): Promise<SharedBank> {
  const suffix = randomBytes(4).toString('hex');
  const subject = await addNode(deployment, operator, 'subject', `Биология ${suffix}`, null);
  const exam = await addNode(deployment, operator, 'exam', `ОГЭ ${suffix}`, null);
  const section = await addNode(deployment, operator, 'section', `Клетка ${suffix}`, subject);
  const topic = await addNode(deployment, operator, 'topic', `Органоиды ${suffix}`, section);
  const sourceName = `Сборник ${suffix}`;
  const place = {
    source_name: sourceName,
    subject: subject.slug,
    exam: exam.slug,
    section: section.slug,
    topic: topic.slug,
    part: 1,
  };
  const choice = choiceTask(suffix, 'main', 'основной', choiceLine);
  const vanishing = choiceTask(suffix, 'vanishing', 'исчезающий', vanishingLine);
  const lines = [
    choiceLineOf(choice, place, files),
    choiceLineOf(vanishing, place),
    ...Array.from({ length: fillerCount }, (_, index) => fillerLineOf(index + 1, suffix, place)),
  ];
  const pictureEvidence: PictureFixtureEvidence[] = [];
  const folder = await mkdtemp(join(tmpdir(), 'ovc-bank-import-'));
  try {
    const file = join(folder, 'tasks.jsonl');
    await writeFile(file, `${lines.map((line) => JSON.stringify(line)).join('\n')}\n`, { mode: 0o600 });
    if (files !== 'none') {
      const directory = `${file}.pictures`;
      await mkdir(directory, { mode: 0o700 });
      if (files === 'picture') {
        await writeFile(join(directory, ownPictureName), pictureBytes, { mode: 0o600 });
      } else {
        await writeFile(join(directory, 'source.txt'), sharedDocumentText, { mode: 0o600 });
        await writeFile(join(directory, 'sample.wav'), sampleWav(), { mode: 0o600 });
      }
      await importSharedPictures(deployment, file, lines.length, files === 'picture' ? 1 : 2, pictureEvidence);
    } else {
      deployment.administer(['bank', 'import', file]);
    }
    const structure = join(folder, 'structure.json');
    await writeFile(
      structure,
      JSON.stringify({
        lines: [fillerLine, choiceLine, vanishingLine].map((line) => ({ part: 1, line, count: 1, topics: [topic.id] })),
      }),
      { mode: 0o600 },
    );
    deployment.administer(['bank', 'structures', 'set', exam.id, subject.id, structure]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
  const publish = ['bank', 'publish', ...lines.map((line) => textOf(line, 'source_key'))];
  if (files !== 'none') {
    const published = pictureFixtureCommand(deployment, 'publish', publish, pictureEvidence);
    if (published.published_count !== lines.length) {
      throw pictureFixtureFailure('publish', 'publication_incomplete', pictureEvidence);
    }
  } else {
    deployment.administer(publish);
  }
  return { subject, exam, section, topic, sourceName, choice, vanishing, fillerCount };
}

export function unpublish(deployment: Deployment, task: SeededTask): void {
  deployment.administer(['bank', 'unpublish', task.key]);
}

export interface OwnTaskPlace {
  readonly subject: SeededNode;
  readonly section: SeededNode;
  readonly topic: SeededNode;
}

export async function seedOwnTaskPlace(deployment: Deployment, operator: TestAccount): Promise<OwnTaskPlace> {
  const suffix = randomBytes(4).toString('hex');
  const subject = await addNode(deployment, operator, 'subject', `Algebra ${suffix}`, null);
  const section = await addNode(deployment, operator, 'section', `Equations ${suffix}`, subject);
  const topic = await addNode(deployment, operator, 'topic', `Quadratic equations ${suffix}`, section);
  return { subject, section, topic };
}

export interface SavedOwnTask {
  readonly id: string;
  readonly version: number;
}

function instructionBlock(text: string): Record<string, unknown> {
  return { id: randomUUID(), type: 'instruction', text };
}

function ownTaskBody(
  title: string,
  place: OwnTaskPlace,
  blockCount: number,
  folderId: string | null = null,
): Record<string, unknown> {
  return {
    title,
    folder_id: folderId,
    subject_id: place.subject.id,
    section_id: place.section.id,
    topic_id: place.topic.id,
    blocks: Array.from({ length: blockCount }, (_, index) => instructionBlock(`Шаг ${String(index + 1)}.`)),
  };
}

export async function createOwnTask(
  deployment: Deployment,
  tutor: TestAccount,
  title: string,
  place: OwnTaskPlace,
  blockCount: number,
  folderId: string | null = null,
): Promise<SavedOwnTask> {
  const created = await send(
    deployment,
    tutor,
    'POST',
    '/bank/own/tasks',
    201,
    ownTaskBody(title, place, blockCount, folderId),
  );
  return { id: textOf(created, 'id'), version: numberOf(created, 'version') };
}

const pictureBytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

export const ownPictureName = 'dot.png';

async function uploadPicture(deployment: Deployment, account: TestAccount): Promise<string> {
  const body = new FormData();
  body.append('file', new Blob([new Uint8Array(pictureBytes)], { type: 'image/png' }), ownPictureName);
  const response = await fetch(`${deployment.apiUrl}/api/v1/uploads?context=prompt_image`, {
    signal: AbortSignal.timeout(10_000),
    method: 'POST',
    headers: {
      Origin: deployment.origin,
      'X-Forwarded-For': testNetAddress(),
      Authorization: `Bearer ${await accessToken(deployment, account)}`,
    },
    body,
  });
  if (response.status !== 201) {
    throw new Error(`uploading a picture answered ${String(response.status)}`);
  }
  return textOf(await response.json(), 'id');
}

export async function createOwnPictureTask(
  deployment: Deployment,
  tutor: TestAccount,
  title: string,
  place: OwnTaskPlace,
): Promise<SavedOwnTask> {
  const pictureId = await uploadPicture(deployment, tutor);
  const created = await send(deployment, tutor, 'POST', '/bank/own/tasks', 201, {
    ...ownTaskBody(title, place, 0),
    blocks: [
      {
        id: randomUUID(),
        type: 'single_choice',
        prompt: 'Что на картинке?',
        points: 1,
        image_ids: [pictureId],
        options: [
          { id: randomUUID(), text: 'Точка', correct: true },
          { id: randomUUID(), text: 'Линия', correct: false },
        ],
      },
    ],
  });
  return { id: textOf(created, 'id'), version: numberOf(created, 'version') };
}

export async function renameOwnTask(
  deployment: Deployment,
  tutor: TestAccount,
  task: SavedOwnTask,
  title: string,
  place: OwnTaskPlace,
  blockCount: number,
): Promise<void> {
  await send(deployment, tutor, 'PUT', `/bank/own/tasks/${task.id}`, 200, {
    ...ownTaskBody(title, place, blockCount),
    version: task.version,
    save_id: randomUUID(),
  });
}

export async function sharedTaskIds(
  deployment: Deployment,
  tutor: TestAccount,
  subject: SeededNode,
): Promise<readonly string[]> {
  const ids: string[] = [];
  let cursor: string | null = null;
  do {
    const page = await send(deployment, tutor, 'POST', '/bank/shared/search', 200, {
      subject_id: subject.id,
      ...(cursor === null ? {} : { cursor }),
    });
    ids.push(...listOf(page, 'items').map((item) => textOf(item, 'id')));
    cursor = optionalTextOf(page, 'next_cursor');
  } while (cursor !== null);
  return ids;
}

export async function collectTask(
  deployment: Deployment,
  tutor: TestAccount,
  bank: 'shared' | 'own',
  taskId: string,
): Promise<string> {
  const entry = await send(deployment, tutor, 'POST', '/bank/basket', 201, { bank, task_id: taskId });
  return textOf(entry, 'id');
}

export async function buildFromBasket(
  deployment: Deployment,
  tutor: TestAccount,
  entryIds: readonly string[],
): Promise<string> {
  const template = await send(deployment, tutor, 'POST', '/bank/basket/build', 201, {
    mode: 'basket',
    entry_ids: entryIds,
  });
  return textOf(template, 'id');
}

export async function copyToOwnBank(deployment: Deployment, tutor: TestAccount, sharedTaskId: string): Promise<string> {
  const task = await send(deployment, tutor, 'POST', `/bank/shared/tasks/${sharedTaskId}/copy`, 201, {
    folder_id: null,
  });
  return textOf(task, 'id');
}

export interface SeededTemplate {
  readonly id: string;
  readonly version: number;
}

export interface TemplateBlockState {
  readonly id: string;
  readonly text: string;
  readonly bankLinked: boolean;
}

export async function createInstructionTemplate(
  deployment: Deployment,
  tutor: TestAccount,
  title: string,
  blockCount: number,
): Promise<SeededTemplate> {
  const created = await send(deployment, tutor, 'POST', '/library/templates', 201, {
    title,
    folder_id: null,
    blocks: Array.from({ length: blockCount }, (_, index) => instructionBlock(`Шаг ${String(index + 1)}.`)),
  });
  return { id: textOf(created, 'id'), version: numberOf(created, 'version') };
}

export async function retitleTemplate(
  deployment: Deployment,
  tutor: TestAccount,
  template: SeededTemplate,
  title: string,
): Promise<void> {
  await send(deployment, tutor, 'PUT', `/library/templates/${template.id}`, 200, {
    title,
    version: template.version,
    save_id: randomUUID(),
    blocks: [instructionBlock('Шаг с другого устройства.')],
  });
}

export async function pickIntoTemplate(
  deployment: Deployment,
  tutor: TestAccount,
  template: SeededTemplate,
  picks: readonly { readonly bank: 'shared' | 'own'; readonly taskId: string }[],
): Promise<SeededTemplate> {
  const saved = await send(deployment, tutor, 'POST', `/bank/templates/${template.id}/bank-picks`, 200, {
    version: template.version,
    picks: picks.map((pick) => ({ bank: pick.bank, task_id: pick.taskId })),
  });
  return { id: template.id, version: numberOf(saved, 'version') };
}

export async function templateBlocks(
  deployment: Deployment,
  tutor: TestAccount,
  templateId: string,
): Promise<readonly TemplateBlockState[]> {
  const template = await send(deployment, tutor, 'GET', `/library/templates/${templateId}`, 200);
  return listOf(template, 'blocks').map((block) => ({
    id: textOf(block, 'id'),
    text: optionalTextOf(block, 'prompt') ?? optionalTextOf(block, 'text') ?? '',
    bankLinked: record(block, 'a block').bank_linked === true,
  }));
}

export async function sharedTaskOnLine(
  deployment: Deployment,
  tutor: TestAccount,
  bank: SharedBank,
  line: number,
): Promise<string> {
  const page = await send(deployment, tutor, 'POST', '/bank/shared/search', 200, {
    subject_id: bank.subject.id,
    exam_id: bank.exam.id,
    line,
  });
  const [first] = listOf(page, 'items');
  if (first === undefined) {
    throw new Error(`no shared task on line ${String(line)}`);
  }
  return textOf(first, 'id');
}

export interface OwnChoiceTask {
  readonly prompt: string;
  readonly right: string;
  readonly wrong: string;
  readonly explanation: string;
}

export async function createOwnChoiceTask(
  deployment: Deployment,
  tutor: TestAccount,
  place: OwnTaskPlace,
  task: OwnChoiceTask,
): Promise<void> {
  await send(deployment, tutor, 'POST', '/bank/own/tasks', 201, {
    ...ownTaskBody('Своё задание с выбором', place, 0),
    blocks: [
      {
        id: randomUUID(),
        type: 'single_choice',
        prompt: task.prompt,
        points: 1,
        explanation: task.explanation,
        options: [
          { id: randomUUID(), text: task.right, correct: true },
          { id: randomUUID(), text: task.wrong, correct: false },
        ],
      },
    ],
  });
}
