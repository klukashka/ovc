import { randomUUID } from 'node:crypto';

import type { Locator, Page, Request, Response, TestInfo } from '@playwright/test';

import {
  type TestAccount,
  newTestAccount,
  pageLoaded,
  pageSettled,
  registerTutor,
  signInThroughTheApi,
  testNetAddress,
} from './accounts.ts';
import type { Deployment } from './deployment.ts';
import { expectDangerConfirmation, expectLastDangerItem } from './dangerActions.ts';
import {
  chooseFromPageMenu,
  diagnosedTest as test,
  expect,
  seedVerifiedUser,
  signUpAndConfirmTutor,
} from './fixtures.ts';
import { type BuilderRecord, installBuilderRecord } from './builder-record.ts';
import { assignmentTitleField, renameAssignment, renameAssignmentButton } from './homework.ts';
import { redactPath } from './diagnostic-redaction.ts';
import { holdFileDownloads } from './held-files.ts';
import { holdThePageModule } from './held-module.ts';
import {
  afterTwoFrames,
  boxOf,
  liftByHandle,
  liftDistance,
  movePointerTo,
  placeholderOf,
  tallViewport,
  placeholderReachesListEnd,
  placeholderTopReaches,
} from './pointerDrag.ts';
import { type PageClockOption, editInItsOwnSaveWindow, installPageClock, skipSaveDelay } from './save-delay.ts';
import { expectRefetchedAfterTheSocketIsReady, trafficAfterReady } from './realtime.ts';
import { accessToken, callApi, inSeedBatches } from './tutoring.ts';

const documentBytes = Buffer.from(
  '%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
);
const pictureBytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);
const tallPicture = {
  width: 120,
  height: 600,
  bytes: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAHgAAAJYCAAAAACMPH0RAAABEElEQVR42u3NMQEAAAwCIKMb3Rg7BgVIj0QsFovFYrFYLBaLxWKxWCwWi8VisVgsFovFYrFYLBaLxWKxWCwWi8VisVgsFovFYrFYLBaLxWKxWCwWi8VisVgsFovFYrFYLBaLxWKxWCwWi8VisVgsFovFYrFYLBaLxWKxWCwWi8VisVgsFovFYrFYLBaLxWKxWCwWi8VisVgsFovFYrFYLBaLxWKxWCwWi8VisVgsFovFYrFYLBaLxWKxWCwWi8VisVgsFovFYrFYLBaLxWKxWCwWi8VisVgsFovFYrFYLBaLxWKxWCwWi8VisVgsFovFYrFYLBaLxWKxWCwWi8VisVgsFovFYrFYLBaLxWKx+Fc8PueoNQmhpFIAAAAASUVORK5CYII=',
    'base64',
  ),
};
const pictureMaxHeight = 320;
const pictureBorderAllowance = 2;
const sentinels = {
  answer: 'zebra-sentinel-answer',
  explanation: 'quokka-sentinel-explanation',
  value: '31.415926',
  tolerance: '0.027182',
  points: 97,
};

type BlockSeed = Readonly<Record<string, unknown>>;

interface SavedTemplate {
  readonly id: string;
  readonly version: number;
}

interface SavedBlock {
  readonly id: string;
  readonly type: string;
  readonly optionIds: readonly string[];
  readonly optionTexts: readonly string[];
}

function objectField(value: unknown, name: string): unknown {
  if (typeof value !== 'object' || value === null || !(name in value)) {
    throw new Error(`the answer has no ${name}`);
  }
  return Object.entries(value).find(([key]) => key === name)?.[1];
}

function stringField(value: unknown, name: string): string {
  const found = objectField(value, name);
  if (typeof found !== 'string') {
    throw new Error(`${name} is not a string`);
  }
  return found;
}

function numberField(value: unknown, name: string): number {
  const found = objectField(value, name);
  if (typeof found !== 'number') {
    throw new Error(`${name} is not a number`);
  }
  return found;
}

function listField(value: unknown, name: string): readonly unknown[] {
  const found = objectField(value, name);
  if (!Array.isArray(found)) {
    throw new Error(`${name} is not a list`);
  }
  return found;
}

async function api(
  deployment: Deployment,
  tutor: TestAccount,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  expected: number,
  body?: unknown,
): Promise<unknown> {
  const answer = await callApi(deployment, await accessToken(deployment, tutor), method, path, body);
  if (answer.status !== expected) {
    throw new Error(`${method} ${path} answered ${String(answer.status)}`);
  }
  return answer.body;
}

async function upload(
  deployment: Deployment,
  tutor: TestAccount,
  context: 'library' | 'prompt_image',
  file: { readonly name: string; readonly type: string; readonly bytes: Buffer },
): Promise<string> {
  const body = new FormData();
  body.append('file', new Blob([new Uint8Array(file.bytes)], { type: file.type }), file.name);
  const response = await fetch(`${deployment.apiUrl}/api/v1/uploads?context=${context}`, {
    signal: AbortSignal.timeout(10_000),
    method: 'POST',
    headers: {
      Origin: deployment.origin,
      'X-Forwarded-For': testNetAddress(),
      Authorization: `Bearer ${await accessToken(deployment, tutor)}`,
    },
    body,
  });
  if (response.status !== 201) {
    throw new Error(`uploading answered ${String(response.status)}`);
  }
  return stringField(await response.json(), 'id');
}

async function createFolder(
  deployment: Deployment,
  tutor: TestAccount,
  name: string,
  parentId: string | null = null,
): Promise<string> {
  return stringField(
    await api(deployment, tutor, 'POST', '/library/folders', 201, { name, parent_id: parentId }),
    'id',
  );
}

async function createMaterial(
  deployment: Deployment,
  tutor: TestAccount,
  title: string,
  folderId: string | null,
): Promise<string> {
  const attachmentId = await upload(deployment, tutor, 'library', {
    name: `${title}.pdf`,
    type: 'application/pdf',
    bytes: documentBytes,
  });
  const created = await api(deployment, tutor, 'POST', '/library/materials', 201, {
    attachment_id: attachmentId,
    title,
    folder_id: folderId,
  });
  return stringField(created, 'id');
}

async function createTemplate(
  deployment: Deployment,
  tutor: TestAccount,
  title: string,
  blocks: readonly BlockSeed[] = [],
): Promise<SavedTemplate> {
  const token = await accessToken(deployment, tutor);
  const response = await fetch(`${deployment.apiUrl}/api/v1/library/templates`, {
    signal: AbortSignal.timeout(10_000),
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: deployment.origin,
      'X-Forwarded-For': testNetAddress(),
      Authorization: `Bearer ${token}`,
      'Idempotency-Key': randomUUID(),
    },
    body: JSON.stringify({ title, folder_id: null, blocks }),
  });
  if (response.status !== 201) {
    throw new Error(`creating a template answered ${String(response.status)}`);
  }
  const created: unknown = await response.json();
  return { id: stringField(created, 'id'), version: numberField(created, 'version') };
}

async function savedBlocks(deployment: Deployment, tutor: TestAccount, id: string): Promise<SavedBlock[]> {
  const template = await api(deployment, tutor, 'GET', `/library/templates/${id}`, 200);
  return listField(template, 'blocks').map((block) => {
    const options =
      typeof block === 'object' && block !== null && 'options' in block ? listField(block, 'options') : [];
    return {
      id: stringField(block, 'id'),
      type: stringField(block, 'type'),
      optionIds: options.map((option) => stringField(option, 'id')),
      optionTexts: options.map((option) => stringField(option, 'text')),
    };
  });
}

function instruction(text: string): BlockSeed {
  return { id: randomUUID(), type: 'instruction', text };
}

function singleChoice(prompt: string, options: readonly string[]): BlockSeed {
  return {
    id: randomUUID(),
    type: 'single_choice',
    prompt,
    points: 1,
    options: options.map((text, index) => ({ id: randomUUID(), text, correct: index === 0 })),
  };
}

function shortText(prompt: string, answers: readonly string[]): BlockSeed {
  return { id: randomUUID(), type: 'short_text', prompt, points: 1, accepted_answers: answers };
}

async function openBuilder(page: Page, tutor: TestAccount, id: string, option: PageClockOption = {}): Promise<void> {
  await installPageClock(page, option);
  await signInThroughTheApi(page, tutor);
  await page.goto(`/homework/templates/${id}`);
  await renameAssignmentButton(page).waitFor();
}

function block(page: Page, name: string): Locator {
  return page.getByRole('region', { name, exact: true });
}

function addBar(page: Page, label = 'Add block'): Locator {
  return page.getByRole('region', { name: label, exact: true });
}

function addTrigger(page: Page): Locator {
  return addBar(page).getByRole('button', { name: 'Add block', exact: true });
}

async function addBlock(page: Page, type: string, label = 'Add block'): Promise<void> {
  await addBar(page, label).getByRole('button', { name: label, exact: true }).click();
  await addBar(page, label).getByRole('button', { name: type, exact: true }).click();
}

function longTemplate(count: number): ReturnType<typeof instruction>[] {
  return Array.from({ length: count }, (_, index) => instruction(`Part ${String(index + 1)} of the reading.`));
}

async function edges(
  locator: Locator,
): Promise<{ readonly top: number; readonly bottom: number; readonly left: number; readonly right: number }> {
  const measured = await layoutBox(locator);
  return {
    top: measured.y,
    bottom: measured.y + measured.height,
    left: measured.x,
    right: measured.x + measured.width,
  };
}

async function chooseBlockAction(page: Page, name: string, action: string): Promise<void> {
  const region = block(page, name);
  await region.getByRole('button', { name: `Actions for block ${name}`, exact: true }).click();
  await region.getByRole('button', { name: action, exact: true }).click();
}

async function deleteBlock(page: Page, name: string): Promise<void> {
  await chooseBlockAction(page, name, 'Delete');
  await dialog(page).getByRole('button', { name: 'Delete block', exact: true }).click();
}

async function layoutBox(
  locator: Locator,
): Promise<{ readonly x: number; readonly y: number; readonly width: number; readonly height: number }> {
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error('the element has no layout box');
  }
  return box;
}

function dialog(page: Page): Locator {
  return page.getByRole('dialog');
}

function isTemplateSave(response: Response, id: string): boolean {
  return (
    response.request().method() === 'PUT' && new URL(response.url()).pathname === `/api/v1/library/templates/${id}`
  );
}

async function holdSaves(page: Page, templateId: string): Promise<() => Promise<void>> {
  let release: () => void = () => undefined;
  const resumed = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/v1/library/templates/*', async (route) => {
    if (route.request().method() === 'PUT') {
      await resumed;
    }
    await route.continue();
  });
  return async () => {
    const answered = page.waitForResponse((response) => isTemplateSave(response, templateId));
    release();
    await answered;
    await page.unroute('**/api/v1/library/templates/*');
  };
}

async function moveTemplate(
  deployment: Deployment,
  tutor: TestAccount,
  template: SavedTemplate,
  folderId: string,
): Promise<void> {
  await api(deployment, tutor, 'PATCH', `/library/templates/${template.id}`, 200, {
    folder_id: folderId,
    version: template.version,
  });
}

async function pictureCount(deployment: Deployment, tutor: TestAccount, id: string): Promise<number> {
  const template = await api(deployment, tutor, 'GET', `/library/templates/${id}`, 200);
  return listField(template, 'blocks')
    .map((entry) =>
      typeof entry === 'object' && entry !== null && 'images' in entry ? listField(entry, 'images') : [],
    )
    .reduce((sum, images) => sum + images.length, 0);
}

async function sentinelTemplate(deployment: Deployment, tutor: TestAccount): Promise<SavedTemplate> {
  const materialId = await createMaterial(deployment, tutor, 'Verb table', null);
  const pictureId = await upload(deployment, tutor, 'prompt_image', {
    name: 'dot.png',
    type: 'image/png',
    bytes: pictureBytes,
  });
  const question = { points: sentinels.points, explanation: sentinels.explanation };
  return createTemplate(deployment, tutor, 'Sentinels', [
    instruction('Read **carefully**.'),
    { id: randomUUID(), type: 'material', material_id: materialId },
    { ...singleChoice('Pick one', ['alpha', 'beta']), ...question, image_ids: [pictureId] },
    {
      id: randomUUID(),
      type: 'multiple_choice',
      prompt: 'Pick some',
      scoring: 'partial',
      options: [
        { id: randomUUID(), text: 'gamma', correct: true },
        { id: randomUUID(), text: 'delta', correct: false },
      ],
      ...question,
    },
    { ...shortText('Say it', [sentinels.answer]), ...question },
    {
      id: randomUUID(),
      type: 'short_number',
      prompt: 'Count it',
      value: sentinels.value,
      tolerance: sentinels.tolerance,
      ...question,
    },
    { id: randomUUID(), type: 'long_text', prompt: 'Write it', max_length: 400, ...question },
    { id: randomUUID(), type: 'file', prompt: 'Send it', allowed_kinds: ['pdf'], max_files: 1, ...question },
  ]);
}

function threeInstructions(): BlockSeed[] {
  return [instruction('First'), instruction('Second'), instruction('Third')];
}

async function dropIsTaken(target: Locator, type: 'dragover' | 'drop', dataType: string): Promise<boolean> {
  return target.evaluate(
    (element, event) => {
      const transfer = new DataTransfer();
      transfer.setData(event.dataType, 'dragged');
      return !element.dispatchEvent(
        new DragEvent(event.type, { dataTransfer: transfer, bubbles: true, cancelable: true }),
      );
    },
    { type, dataType },
  );
}

function templateSaves(page: Page, id: string): Request[] {
  const saves: Request[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT' && new URL(request.url()).pathname === `/api/v1/library/templates/${id}`) {
      saves.push(request);
    }
  });
  return saves;
}

async function textareaValues(page: Page, label: string): Promise<string[]> {
  return page
    .getByRole('textbox', { name: label, exact: true })
    .evaluateAll((elements) =>
      elements.map((element) => (element instanceof HTMLTextAreaElement ? element.value : '')),
    );
}

test.use({ locale: 'en-GB', viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });

function issueRequests(page: Page): string[] {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/issues') {
      requests.push(request.url());
    }
  });
  return requests;
}

async function expectNoIssue(page: Page, id: string, requests: readonly string[]): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`/homework/templates/${id}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Issue assignment', exact: true })).toHaveCount(0);
  expect(requests).toEqual([]);
}

const choices = [
  ['Instruction', 'Text and instructions for students'],
  ['Material', 'A file from your library'],
  ['Single choice', 'One correct option'],
  ['Multiple choice', 'Several correct options'],
  ['Short text', 'An answer checked against accepted text'],
  ['Number', 'A number with an allowed tolerance'],
  ['Matching', 'Match pairs'],
  ['Ordering', 'Put items in order'],
  ['Fill the gaps', 'Complete a text'],
  ['Table', 'Fill selected cells'],
  ['Long text', 'A written answer for you to check'],
  ['File', 'Files for you to check'],
  ['From the task bank', 'Tasks from the shared bank and yours'],
] as const;

async function expectChoices(container: Locator): Promise<void> {
  await container.getByRole('button', { name: 'Add block', exact: true }).click();
  await expect(container.getByRole('button')).toHaveCount(choices.length + 1);
  for (const [name, hint] of choices) {
    await expect(container.getByRole('button', { name, exact: true })).toHaveAccessibleDescription(hint);
  }
  for (const group of ['Materials', 'Checked automatically', 'Checked by you', 'From the bank']) {
    await expect(container.getByText(group, { exact: true })).toBeVisible();
  }
}

async function waitForWideBuilder(page: Page): Promise<void> {
  await page.getByRole('navigation', { name: 'Block navigation', exact: true }).waitFor();
  await page.getByRole('region', { name: 'Add block', exact: true }).waitFor();
}

test.describe('builder heading and readiness', () => {
  test('the builder counts as loaded only once the texts of Save to bank have loaded', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs', [instruction('Read the text')]);
    const bankTexts = await holdThePageModule(page, 'bankTexts.en');
    await signInThroughTheApi(page, tutor);
    await page.goto(`/homework/templates/${template.id}`);
    await bankTexts.requested;
    const blockList = page.locator('[aria-busy]:has(> [data-reorder-item])');
    await page.locator('[aria-busy="true"]:has(> [data-reorder-item])').waitFor();
    const order: string[] = [];
    const loaded = pageLoaded(page).then(() => {
      order.push('loaded');
    });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });

    order.push('released');
    bankTexts.release();
    await loaded;

    expect(order).toEqual(['released', 'loaded']);
    await expect(blockList).toHaveAttribute('aria-busy', 'false');
  });

  test("the page heading shows the assignment's title and the tab keeps the builder's title", async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');

    await openBuilder(page, tutor, template.id);

    await expect(page.getByRole('heading', { level: 1, name: 'Verbs', exact: true })).toBeVisible();
    await expect(page).toHaveTitle('Assignment builder · OVC');
  });

  test('typing a new title updates the heading and saves it', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');
    await openBuilder(page, tutor, template.id);
    const saved = page.waitForResponse((response) => isTemplateSave(response, template.id));

    await renameAssignment(page, 'Past simple');

    await saved;
    await expect(page.getByRole('heading', { level: 1, name: 'Past simple', exact: true })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
    await expect(page).toHaveTitle('Assignment builder · OVC');
  });

  test('the add bar offers the twelve types and the task bank in four groups, each with its hint', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');

    await openBuilder(page, tutor, template.id);

    await expectChoices(addBar(page));
  });

  test('a fresh draft shows no problem messages and says it is a draft', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');

    await openBuilder(page, tutor, template.id);

    await expect(page.getByText('Draft — not ready to issue yet', { exact: true })).toBeVisible();
    await expect(page.getByText('Add at least one block', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Issue assignment', exact: true })).toBeVisible();
  });

  test('the builder header shows the readiness pill beside the title, with Preview and Issue at the row’s end', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');

    await openBuilder(page, tutor, template.id);

    const header = page.getByRole('main').locator('header').first();
    const issue = header.getByRole('button', { name: 'Issue assignment', exact: true });
    await expect(header.getByRole('heading', { level: 1, name: 'Verbs', exact: true })).toBeVisible();
    await expect(header.getByText('Draft', { exact: true })).toBeVisible();
    await expect(header.getByRole('button', { name: 'Preview', exact: true })).toBeVisible();
    await expect(issue).toBeVisible();
    const headerBox = await layoutBox(header);
    const issueBox = await layoutBox(issue);
    expect(Math.round(issueBox.x + issueBox.width)).toBe(Math.round(headerBox.x + headerBox.width));
  });

  test('Issue on an assignment with no blocks reveals the problem and focuses the add trigger', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');
    await openBuilder(page, tutor, template.id);
    const requests = issueRequests(page);

    await page.getByRole('button', { name: 'Issue assignment', exact: true }).click();

    await expect(addTrigger(page)).toBeFocused();
    await expect(page.getByText('Add at least one block', { exact: true })).toBeVisible();
    await expectNoIssue(page, template.id, requests);
  });

  test("Issue on an incomplete question reveals its problems and focuses that block's heading", async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs', [singleChoice('', ['went'])]);
    await openBuilder(page, tutor, template.id);
    const requests = issueRequests(page);

    await page.getByRole('button', { name: 'Issue assignment', exact: true }).click();

    await expect(block(page, '1. Single choice').getByRole('heading')).toBeFocused();
    await expect(page.getByText('Add at least two options', { exact: true })).toBeVisible();
    await expect(page.getByText('Write the question', { exact: true })).toBeVisible();
    await expectNoIssue(page, template.id, requests);
  });

  test('Escape discards a draft title and returns focus to the rename button', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');
    await openBuilder(page, tutor, template.id);
    const rename = renameAssignmentButton(page);
    await rename.click();
    await expect(assignmentTitleField(page)).toBeFocused();
    await assignmentTitleField(page).fill('Draft title');
    await page.keyboard.press('Escape');
    await expect(assignmentTitleField(page)).toHaveCount(0);
    await expect(rename).toBeFocused();
    await expect(page.getByRole('heading', { level: 1, name: 'Verbs' })).toBeVisible();
  });

  test('an empty rename leaves the saved title and never issues the assignment', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');
    await openBuilder(page, tutor, template.id);
    const requests = issueRequests(page);

    await renameAssignment(page, '');

    await expect(assignmentTitleField(page)).toBeFocused();
    await expect(page.getByText('Enter a title', { exact: true })).toBeVisible();
    await expectNoIssue(page, template.id, requests);
  });

  test('Issue while the assignment cannot be saved reveals nothing and focuses the refusal alert', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');
    await installPageClock(page, { pageClock: true });
    await signInThroughTheApi(page, tutor);
    const traffic = trafficAfterReady(page, [`/api/v1/library/templates/${template.id}`]);
    await traffic.initialize();
    await page.goto(`/homework/templates/${template.id}`);
    await renameAssignmentButton(page).waitFor();
    await expectRefetchedAfterTheSocketIsReady(traffic);
    const release = await holdSaves(page, template.id);
    diagnostics.expectFailure({ method: 'PUT', path: `/api/v1/library/templates/${template.id}`, status: 404 });
    const requests = issueRequests(page);
    await renameAssignmentButton(page).click();
    const title = assignmentTitleField(page);
    await title.fill('Past simple');
    await title.press('Enter');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await page.getByRole('heading', { level: 1, name: 'Past simple', exact: true }).waitFor();
    await api(deployment, tutor, 'DELETE', `/library/templates/${template.id}`, 204);
    const saved = page.waitForResponse((response) => isTemplateSave(response, template.id));

    await page.getByRole('button', { name: 'Issue assignment', exact: true }).click();
    await release();

    expect((await saved).status()).toBe(404);
    await expect(page.getByRole('alert')).toBeFocused();
    await expect(page.getByText('Add at least one block', { exact: true })).toHaveCount(0);
    await expectNoIssue(page, template.id, requests);
  });

  test('a builder whose template is deleted elsewhere shows Page not found and focuses the heading', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');
    await signInThroughTheApi(page, tutor);
    const traffic = trafficAfterReady(page, [`/api/v1/library/templates/${template.id}`, '/api/v1/library/folders']);
    await traffic.initialize();
    await page.goto(`/homework/templates/${template.id}`);
    await renameAssignmentButton(page).waitFor();
    await expectRefetchedAfterTheSocketIsReady(traffic);
    await renameAssignmentButton(page).focus();
    await api(deployment, tutor, 'DELETE', `/library/templates/${template.id}`, 204);
    diagnostics.expectFailure({ method: 'GET', path: `/api/v1/library/templates/${template.id}`, status: 404 });
    const releaseFolders = await holdTheFolderRefetch(page);

    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    });

    await expect(page.getByRole('heading', { level: 1, name: 'Page not found', exact: true })).toBeFocused();
    await expect(renameAssignmentButton(page)).toHaveCount(0);
    if (await releaseFolders()) diagnostics.expectAbortedRequest(/^\/api\/v1\/library\/folders$/);
  });

  test('a builder opened on a deleted template shows Page not found as its heading and tab title', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');
    await api(deployment, tutor, 'DELETE', `/library/templates/${template.id}`, 204);
    await signInThroughTheApi(page, tutor);
    diagnostics.expectFailure({ method: 'GET', path: `/api/v1/library/templates/${template.id}`, status: 404 });

    await page.goto(`/homework/templates/${template.id}`);

    await expect(page.getByRole('heading', { level: 1, name: 'Page not found', exact: true })).toBeFocused();
    await expect(page).toHaveTitle('Page not found · OVC');
  });

  test('an unconfirmed tutor sees the problems under their fields', async ({ page, deployment }) => {
    const tutor = newTestAccount('Unconfirmed tutor');
    await registerTutor(deployment, tutor, 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs', [singleChoice('', ['went'])]);

    await openBuilder(page, tutor, template.id);

    await expect(block(page, '1. Single choice').getByText('Write the question', { exact: true })).toBeVisible();
    await expect(block(page, '1. Single choice').getByText('Add at least two options', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Issue assignment', exact: true })).toHaveCount(0);
  });
});

test.describe('builder block actions', () => {
  test("Delete is the block menu's last item after a separator, styled as dangerous", async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs', [instruction('Read')]);
    await openBuilder(page, tutor, template.id);

    await page.getByRole('button', { name: 'Actions for block 1. Instruction', exact: true }).click();

    await expectLastDangerItem(page, 'Delete', true);
  });

  test('Delete asks first, names the block and opens on Cancel', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs', [instruction('Read')]);
    await openBuilder(page, tutor, template.id);

    await chooseBlockAction(page, '1. Instruction', 'Delete');

    await expect(dialog(page)).toHaveAccessibleName('Delete block 1. Instruction?');
    await expectDangerConfirmation(dialog(page), 'Delete block', 'Cancel');
    await expect(dialog(page)).toContainText('This cannot be undone. The assignment will be saved automatically.');
  });

  test("Cancel in the delete dialog keeps the block, returns focus to the block's menu button and sends no save", async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs', [instruction('Read')]);
    await openBuilder(page, tutor, template.id);
    const saves: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'PUT' && new URL(request.url()).pathname.startsWith('/api/v1/library/templates/')) {
        saves.push(request.url());
      }
    });
    await chooseBlockAction(page, '1. Instruction', 'Delete');

    await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click();

    await expect(page.getByRole('button', { name: 'Actions for block 1. Instruction', exact: true })).toBeFocused();
    await expect(block(page, '1. Instruction').getByRole('textbox', { name: 'Text', exact: true })).toHaveValue('Read');
    expect(saves).toEqual([]);
  });

  test("Escape in the delete dialog returns focus to the block's menu button", async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs', [instruction('Read')]);
    await openBuilder(page, tutor, template.id);
    await chooseBlockAction(page, '1. Instruction', 'Delete');
    await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).waitFor();

    await page.keyboard.press('Escape');

    await expect(page.getByRole('button', { name: 'Actions for block 1. Instruction', exact: true })).toBeFocused();
  });

  test('at 100 blocks a press on the add trigger inserts nothing', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(
      deployment,
      tutor,
      'Verbs',
      Array.from({ length: 100 }, () => instruction('Read')),
    );
    await openBuilder(page, tutor, template.id);
    const instructionButton = addTrigger(page);

    await instructionButton.dispatchEvent('click');

    await expect(instructionButton).toHaveAttribute('aria-expanded', 'false');
    await expect(instructionButton).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('textbox', { name: 'Text', exact: true })).toHaveCount(100);
  });

  test('Duplicate is unavailable in the block menu at 100 blocks', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(
      deployment,
      tutor,
      'Verbs',
      Array.from({ length: 100 }, () => instruction('Read')),
    );
    await openBuilder(page, tutor, template.id);

    await page.getByRole('button', { name: 'Actions for block 1. Instruction', exact: true }).click();

    await expect(page.getByRole('button', { name: 'Duplicate', exact: true })).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('button', { name: 'Delete', exact: true })).toHaveAttribute('aria-disabled', 'false');
  });
});

test.describe('wide builder', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('the add bar offers the same choices at 1440 px', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');

    await openBuilder(page, tutor, template.id);

    await expectChoices(addBar(page));
    await expect(page.getByRole('navigation', { name: 'Block navigation' })).toBeVisible();
  });

  test('Issue on an assignment with no blocks focuses the add trigger at 1440 px', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');
    await openBuilder(page, tutor, template.id);
    await waitForWideBuilder(page);
    const requests = issueRequests(page);

    await page.getByRole('button', { name: 'Issue assignment', exact: true }).click();

    await expect(page.getByRole('button', { name: 'Add block', exact: true })).toBeFocused();
    await expect(page.getByText('Add at least one block', { exact: true })).toBeVisible();
    await expectNoIssue(page, template.id, requests);
  });

  for (const position of [1, 3, 5]) {
    test(`choosing block ${String(position)} in the navigation aligns it and focuses its heading`, async ({
      page,
      deployment,
    }) => {
      const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
      const template = await createTemplate(deployment, tutor, 'Verbs', longTemplate(5));
      await openBuilder(page, tutor, template.id);
      await waitForWideBuilder(page);
      const name = `${String(position)}. Instruction`;
      await page
        .getByRole('navigation', { name: 'Block navigation' })
        .getByRole('button', { name, exact: true })
        .click();
      const card = block(page, name);
      await expect(card.getByRole('heading')).toBeFocused();
      await expect.poll(async () => Math.abs((await edges(card)).top)).toBeLessThanOrEqual(1);
    });
  }

  test('dragging by the navigation handle changes the block order and saves it after reload', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const first = instruction('First');
    const second = singleChoice('Choose', ['a', 'b']);
    const template = await createTemplate(deployment, tutor, 'Order', [first, second]);
    await signInThroughTheApi(page, tutor);
    const traffic = trafficAfterReady(page, [`/api/v1/library/templates/${template.id}`]);
    await traffic.initialize();
    await page.goto(`/homework/templates/${template.id}`);
    await waitForWideBuilder(page);
    await expectRefetchedAfterTheSocketIsReady(traffic);
    const nav = page.getByRole('navigation', { name: 'Block navigation', exact: true });
    const rows = nav.getByRole('listitem');
    const from = await boxOf(rows.first().locator('[data-hint="Drag to reorder"]'));
    const to = await boxOf(rows.last());
    const x = from.x + from.width / 2;
    await page.mouse.move(x, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, to.y + to.height - 4, { steps: 12 });
    await expect(rows.first()).toHaveAttribute('data-lifted', '');
    const saved = page.waitForResponse((response) => isTemplateSave(response, template.id));

    await page.mouse.up();
    expect((await saved).ok()).toBe(true);
    expect((await savedBlocks(deployment, tutor, template.id)).map((entry) => entry.id)).toEqual([second.id, first.id]);

    await page.reload();
    await expect(nav.getByRole('button')).toHaveText(['1. Single choice', '2. Instruction']);
    await expect(block(page, '2. Instruction').getByRole('textbox', { name: 'Text', exact: true })).toHaveValue(
      'First',
    );
  });

  test('choosing a type in the add bar inserts it and focuses its first field', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');
    await openBuilder(page, tutor, template.id);
    await waitForWideBuilder(page);

    await addBlock(page, 'Instruction');

    await expect(block(page, '1. Instruction').getByRole('textbox', { name: 'Text', exact: true })).toBeFocused();
  });

  test('cancelling the picker opened from the add bar returns focus to the add trigger', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');
    await openBuilder(page, tutor, template.id);
    await waitForWideBuilder(page);
    await addBlock(page, 'Material');

    await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click();

    await expect(addTrigger(page)).toBeFocused();
  });

  test("choosing a material from the add bar focuses the new block's Change material", async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createMaterial(deployment, tutor, 'Verb table', null);
    const template = await createTemplate(deployment, tutor, 'Materials', [instruction('Read it.')]);
    await openBuilder(page, tutor, template.id);
    await waitForWideBuilder(page);
    await addBlock(page, 'Material');

    await dialog(page)
      .getByRole('button', { name: /^Verb table/ })
      .click();

    const material = block(page, '2. Material');
    await expect(material.getByRole('button', { name: 'Change material', exact: true })).toBeFocused();
    await expect(material.getByText('Verb table.pdf')).toBeVisible();
  });

  test('deleting the only block at 1440 px focuses the add trigger', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs', [instruction('Read')]);
    await openBuilder(page, tutor, template.id);
    await waitForWideBuilder(page);
    await chooseBlockAction(page, '1. Instruction', 'Delete');

    await dialog(page).getByRole('button', { name: 'Delete block', exact: true }).click();

    await expect(page.getByRole('button', { name: 'Add block', exact: true })).toBeFocused();
  });

  test('a title and a folder name with markup show as text in the builder header and navigation', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const markupTitle = '<img src=x onerror=alert(1)>';
    const markupFolder = '<b>Grammar</b>';
    const folder = await createFolder(deployment, tutor, markupFolder);
    const template = await createTemplate(deployment, tutor, markupTitle, [instruction('Read')]);
    await moveTemplate(deployment, tutor, template, folder);

    await openBuilder(page, tutor, template.id);

    await expect(page.getByRole('heading', { level: 1, name: markupTitle, exact: true })).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Folder path' }).getByRole('link', { name: markupFolder, exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Block navigation' }).getByRole('button')).toHaveText([
      '1. Instruction',
    ]);
    await expect(page.locator('main header img, main nav bdi b')).toHaveCount(0);
    await expect(page).toHaveTitle('Assignment builder · OVC');
  });
});

test.describe('builder layout switches', () => {
  test('widening from 1024 to 1440 px with an add-bar button focused keeps focus on it', async ({
    page,
    deployment,
  }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');
    await openBuilder(page, tutor, template.id);
    await addTrigger(page).click();
    const material = addBar(page).getByRole('button', { name: 'Material', exact: true });
    await material.focus();

    await page.setViewportSize({ width: 1440, height: 900 });

    await page.getByRole('navigation', { name: 'Block navigation' }).waitFor();
    await expect(material).toBeFocused();
  });

  test('narrowing from 1440 to 1024 px with a navigation entry focused moves focus to the heading', async ({
    page,
    deployment,
  }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs', [instruction('Read')]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openBuilder(page, tutor, template.id);
    await waitForWideBuilder(page);
    await page
      .getByRole('navigation', { name: 'Block navigation' })
      .getByRole('button', { name: '1. Instruction', exact: true })
      .focus();

    await page.setViewportSize({ width: 1024, height: 900 });

    await expect(page.getByRole('heading', { level: 1, name: 'Verbs', exact: true })).toBeFocused();
  });

  test('a focused block field keeps focus and its unsaved text across a widening from 1024 to 1440 px', async ({
    page,
    deployment,
  }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs', [instruction('Read')]);
    await openBuilder(page, tutor, template.id, { pageClock: true });
    await addBar(page).waitFor();
    const field = block(page, '1. Instruction').getByRole('textbox', { name: 'Text', exact: true });
    await field.fill('Unsaved text');
    const original = await field.elementHandle();

    await page.setViewportSize({ width: 1440, height: 900 });

    await expect(field).toBeFocused();
    await expect(field).toHaveValue('Unsaved text');
    expect(await original.evaluate((element) => element.isConnected && element === document.activeElement)).toBe(true);
    await expect(page.getByRole('button', { name: 'Add block', exact: true })).toBeVisible();
    await original.dispose();
  });
});

test.describe('builder add bar', () => {
  test('the add bar stays below the last block while the list is taller than the window', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Long reading', longTemplate(30));

    await openBuilder(page, tutor, template.id);

    await expect(addBar(page)).toBeVisible();
    const bar = await edges(addBar(page));
    const lastBlock = await edges(block(page, '30. Instruction'));
    expect(bar.top).toBeGreaterThanOrEqual(lastBlock.bottom);
    expect(lastBlock.bottom).toBeGreaterThan(900);
  });

  test('the add bar rests under the last block at the end of the list', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Long reading', longTemplate(30));
    await openBuilder(page, tutor, template.id);
    await addBar(page).waitFor();

    await page.evaluate((): void => {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    });

    await expect
      .poll(
        async (): Promise<number> =>
          (await edges(addBar(page))).top - (await edges(block(page, '30. Instruction'))).bottom,
      )
      .toBeGreaterThanOrEqual(0);
  });

  test('narrowing the picture category survives a template reload', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Photos', [
      { id: randomUUID(), type: 'file', prompt: 'Photo', allowed_kinds: ['images'], max_files: 1, points: 1 },
    ]);
    await openBuilder(page, tutor, template.id, { pageClock: true });
    const file = block(page, '1. File');
    const choose = file.getByRole('button', { name: 'Choose formats', exact: true });
    await choose.click();
    const saved = page.waitForResponse((response) => isTemplateSave(response, template.id));

    await file.getByRole('button', { name: 'JPEG', exact: true }).click();
    await skipSaveDelay(page);
    const response = await saved;
    await page.reload();
    await choose.click();

    expect(response.ok()).toBe(true);
    await expect(file.getByRole('button', { name: 'Pictures · 4 of 5', exact: true })).toHaveAttribute(
      'aria-pressed',
      'mixed',
    );
    await expect(file.getByRole('button', { name: 'JPEG', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await expect(file.getByRole('button', { name: 'JPG', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  test('between blocks Escape restores focus', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', [instruction('One'), instruction('Two')]);
    await openBuilder(page, tutor, template.id, { pageClock: true });
    const label = 'Add block after item 1';
    const trigger = page.getByRole('button', { name: label, exact: true });
    await trigger.focus();
    await trigger.press('Enter');
    await trigger.press('Tab');

    await addBar(page, label).getByRole('button', { name: 'Instruction', exact: true }).press('Escape');

    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toHaveCSS('opacity', '1');
  });

  test('between blocks insertion saves at the selected position', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', [instruction('One'), instruction('Two')]);
    await openBuilder(page, tutor, template.id, { pageClock: true });
    const label = 'Add block after item 1';
    const saved = page.waitForResponse((response) => isTemplateSave(response, template.id));

    await addBlock(page, 'Instruction', label);
    const text = block(page, '2. Instruction').getByRole('textbox', { name: 'Text', exact: true });
    const focused = await text.evaluate((element) => document.activeElement === element);
    await text.fill('Middle');
    await skipSaveDelay(page);
    const response = await saved;
    await page.reload();
    await block(page, '3. Instruction').waitFor();

    expect(focused).toBe(true);
    expect(response.ok()).toBe(true);
    expect(await textareaValues(page, 'Text')).toEqual(['One', 'Middle', 'Two']);
  });

  test('a new block from the add bar goes to the end after an earlier block was focused', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', [
      instruction('First'),
      instruction('Second'),
      instruction('Third'),
    ]);
    await openBuilder(page, tutor, template.id);
    await block(page, '1. Instruction').getByRole('textbox', { name: 'Text', exact: true }).focus();

    await addBlock(page, 'Single choice');

    await expect(block(page, '4. Single choice').getByRole('textbox', { name: 'Question', exact: true })).toBeFocused();
  });

  for (const width of [1440, 1024, 390]) {
    test(`the add trigger stands above its buttons at ${String(width)} px`, async ({ page, deployment }) => {
      const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
      const template = await createTemplate(deployment, tutor, 'Verbs');
      await page.setViewportSize({ width, height: 900 });

      await openBuilder(page, tutor, template.id);

      await addTrigger(page).click();
      const heading = await edges(addTrigger(page));
      const tops = await addBar(page)
        .getByRole('group')
        .getByRole('button')
        .evaluateAll((buttons): number[] => buttons.map((button): number => button.getBoundingClientRect().top));
      expect(tops).toHaveLength(choices.length);
      for (const top of tops) expect(top).toBeGreaterThanOrEqual(heading.bottom);
    });
  }
});

test.describe('builder add bar at 1440 px', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('the add bar sits to the left of navigation at 1440 px', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs', [instruction('Read')]);

    await openBuilder(page, tutor, template.id);

    await waitForWideBuilder(page);
    const navigation = await edges(page.getByRole('navigation', { name: 'Block navigation' }));
    const blocks = await edges(page.getByRole('region', { name: 'Blocks', exact: true }));
    const bar = await edges(addBar(page));
    expect(bar.right).toBeLessThan(navigation.left);
    expect(Math.abs(bar.left - blocks.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(bar.right - blocks.right)).toBeLessThanOrEqual(1);
  });
});

test.describe('builder add bar below 1024 px', () => {
  for (const [width, height] of [
    [360, 780],
    [800, 900],
  ] as const) {
    test(`at ${String(width)} px the add bar follows the last block without sticking`, async ({ page, deployment }) => {
      const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
      const template = await createTemplate(deployment, tutor, 'Long reading', longTemplate(30));
      await page.setViewportSize({ width, height });

      await openBuilder(page, tutor, template.id);

      await addBar(page).waitFor();
      const bar = await edges(addBar(page));
      const lastBlock = await edges(block(page, '30. Instruction'));
      expect(bar.top).toBeGreaterThan(height);
      expect(bar.top).toBeGreaterThanOrEqual(lastBlock.bottom);
    });
  }
});

test.describe('builder blocks', () => {
  test('every block type is built through the page, saved, and shown as ready to issue', async ({
    page,
    deployment,
    control,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const folderId = await createFolder(deployment, tutor, 'Grammar');
    await createMaterial(deployment, tutor, 'Irregular verbs', folderId);
    const template = await createTemplate(deployment, tutor, 'New assignment');
    await openBuilder(page, tutor, template.id, { pageClock: true });

    const renameDialog = page.getByRole('dialog', { name: 'Rename assignment' });
    await editInItsOwnSaveWindow(control, async () => {
      await renameAssignmentButton(page).click();
      const title = assignmentTitleField(page);
      await title.selectText();
      await title.pressSequentially('Past simple');
      await expect(title).toHaveValue('Past simple');
      await renameDialog.getByRole('button', { name: 'Save', exact: true }).click();
    });
    await expect(renameDialog).toBeHidden();
    await editInItsOwnSaveWindow(control, () => addBlock(page, 'Instruction'));
    await editInItsOwnSaveWindow(control, () =>
      block(page, '1. Instruction').getByRole('textbox', { name: 'Text', exact: true }).fill('Read the **rules**.'),
    );
    await editInItsOwnSaveWindow(control, () => addBlock(page, 'Single choice'));
    const single = block(page, '2. Single choice');
    await editInItsOwnSaveWindow(control, () =>
      single.getByRole('textbox', { name: 'Question', exact: true }).fill('Past of go?'),
    );
    await editInItsOwnSaveWindow(control, () =>
      single.getByRole('textbox', { name: 'Option 1', exact: true }).fill('goed'),
    );
    await editInItsOwnSaveWindow(control, () =>
      single.getByRole('textbox', { name: 'Option 2', exact: true }).fill('went'),
    );
    await editInItsOwnSaveWindow(control, () =>
      single.getByRole('radio', { name: 'Correct: option 2', exact: true }).check(),
    );
    await editInItsOwnSaveWindow(control, () => addBlock(page, 'Multiple choice'));
    const multiple = block(page, '3. Multiple choice');
    await editInItsOwnSaveWindow(control, () =>
      multiple.getByRole('textbox', { name: 'Question', exact: true }).fill('Irregular verbs?'),
    );
    await editInItsOwnSaveWindow(control, () =>
      multiple.getByRole('textbox', { name: 'Option 1', exact: true }).fill('go'),
    );
    await editInItsOwnSaveWindow(control, () =>
      multiple.getByRole('textbox', { name: 'Option 2', exact: true }).fill('walk'),
    );
    await editInItsOwnSaveWindow(control, () =>
      multiple.getByRole('checkbox', { name: 'Correct: option 1', exact: true }).check(),
    );
    await editInItsOwnSaveWindow(control, () =>
      multiple.getByRole('radio', { name: 'Partial credit', exact: true }).check(),
    );
    await editInItsOwnSaveWindow(control, () => addBlock(page, 'Short text'));
    const short = block(page, '4. Short text');
    await editInItsOwnSaveWindow(control, () =>
      short.getByRole('textbox', { name: 'Question', exact: true }).fill('Past of see?'),
    );
    await editInItsOwnSaveWindow(control, () =>
      short.getByRole('textbox', { name: 'New accepted answer', exact: true }).fill('saw'),
    );
    await editInItsOwnSaveWindow(control, () =>
      short.getByRole('textbox', { name: 'New accepted answer', exact: true }).press('Enter'),
    );
    await editInItsOwnSaveWindow(control, () => addBlock(page, 'Number'));
    const number = block(page, '5. Number');
    await editInItsOwnSaveWindow(control, () =>
      number.getByRole('textbox', { name: 'Question', exact: true }).fill('Half of seven?'),
    );
    await editInItsOwnSaveWindow(control, () =>
      number.getByRole('textbox', { name: 'Correct value', exact: true }).fill('3.5'),
    );
    await editInItsOwnSaveWindow(control, () =>
      number.getByRole('textbox', { name: 'Tolerance', exact: true }).fill('0.1'),
    );
    await editInItsOwnSaveWindow(control, () => addBlock(page, 'Long text'));
    const long = block(page, '6. Long text');
    await editInItsOwnSaveWindow(control, () =>
      long.getByRole('textbox', { name: 'Question', exact: true }).fill('Describe your weekend.'),
    );
    await editInItsOwnSaveWindow(control, () =>
      long.getByRole('textbox', { name: 'Character limit', exact: true }).fill('300'),
    );
    await editInItsOwnSaveWindow(control, () => addBlock(page, 'File'));
    const file = block(page, '7. File');
    await editInItsOwnSaveWindow(control, () =>
      file.getByRole('textbox', { name: 'Question', exact: true }).fill('Record yourself.'),
    );
    const answerFiles = file.getByRole('group', { name: 'Files the student can attach to their answer', exact: true });
    await editInItsOwnSaveWindow(control, () =>
      answerFiles.getByRole('button', { name: 'Audio', exact: true }).click(),
    );
    await editInItsOwnSaveWindow(control, () =>
      file.getByRole('textbox', { name: 'Maximum number of files', exact: true }).fill('2'),
    );
    await editInItsOwnSaveWindow(control, () => addBlock(page, 'Material'));
    await editInItsOwnSaveWindow(control, () =>
      dialog(page).getByRole('button', { name: 'Grammar', exact: true }).click(),
    );
    await editInItsOwnSaveWindow(control, () =>
      dialog(page)
        .getByRole('button', { name: /^Irregular verbs/ })
        .click(),
    );
    await skipSaveDelay(page);
    await page.getByText('Ready to issue', { exact: true }).waitFor();
    await page
      .getByRole('status')
      .filter({ hasText: /^Saved$/ })
      .waitFor();

    const blocks = await savedBlocks(deployment, tutor, template.id);
    expect(blocks.map((saved) => saved.type)).toEqual([
      'instruction',
      'single_choice',
      'multiple_choice',
      'short_text',
      'short_number',
      'long_text',
      'file',
      'material',
    ]);
    expect(blocks[1]?.optionTexts).toEqual(['goed', 'went']);
    await expect(block(page, '8. Material').getByText('Irregular verbs.pdf')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Past simple', exact: true })).toBeVisible();
  });

  test('a save shows Saving… while it is in flight and Saved once it answers', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');
    await openBuilder(page, tutor, template.id, { pageClock: true });
    const release = await holdSaves(page, template.id);

    await renameAssignment(page, 'Verbs, week 2');
    await skipSaveDelay(page);
    await page.getByRole('status').filter({ hasText: 'Saving…' }).waitFor();
    await release();

    await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Saving…' })).toHaveCount(0);
  });

  test('a stale save shows the changed-elsewhere notice with focus and keeps the typing', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');
    const folderId = await createFolder(deployment, tutor, 'Archive');
    await openBuilder(page, tutor, template.id, { pageClock: true });
    await moveTemplate(deployment, tutor, template, folderId);
    diagnostics.expectFailure({ method: 'PUT', path: `/api/v1/library/templates/${template.id}`, status: 409 });

    await renameAssignment(page, 'Verbs typed here');
    await skipSaveDelay(page);

    await expect(page.getByRole('status').filter({ hasText: 'This changed elsewhere' })).toBeFocused();
    await expect(page.getByRole('heading', { level: 1, name: 'Verbs typed here', exact: true })).toBeVisible();
  });

  test('Reload after a stale save shows the stored template and focuses the title', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');
    const folderId = await createFolder(deployment, tutor, 'Archive');
    await installPageClock(page, { pageClock: true });
    await signInThroughTheApi(page, tutor);
    const path = `/api/v1/library/templates/${template.id}`;
    const traffic = trafficAfterReady(page, [path]);
    await traffic.initialize();
    await page.goto(`/homework/templates/${template.id}`);
    await renameAssignmentButton(page).waitFor();
    await expectRefetchedAfterTheSocketIsReady(traffic);
    const release = await holdSaves(page, template.id);
    diagnostics.expectFailure({ method: 'PUT', path, status: 409 });
    const pending = page.waitForRequest(
      (request) => request.method() === 'PUT' && new URL(request.url()).pathname === path,
    );
    await renameAssignment(page, 'Verbs typed here');
    await skipSaveDelay(page);
    const save = await pending;
    await moveTemplate(deployment, tutor, template, folderId);
    await release();
    const response = await save.response();
    await page.getByRole('status').filter({ hasText: 'This changed elsewhere' }).waitFor();

    await page.getByRole('button', { name: 'Reload', exact: true }).click();

    expect(response?.status()).toBe(409);
    await expect(renameAssignmentButton(page)).toBeFocused();
    await expect(page.getByRole('heading', { level: 1, name: 'Verbs', exact: true })).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Folder path' }).getByRole('link', { name: 'Archive' }),
    ).toBeVisible();
  });

  test('an all-spaces rename shows a validation message and is not saved', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Verbs');
    await openBuilder(page, tutor, template.id, { pageClock: true });
    const saves: string[] = [];
    page.on('request', (request) => {
      if (
        request.method() === 'PUT' &&
        new URL(request.url()).pathname === `/api/v1/library/templates/${template.id}`
      ) {
        saves.push(request.url());
      }
    });

    await renameAssignmentButton(page).click();
    const title = assignmentTitleField(page);
    await title.selectText();
    await title.pressSequentially('   ');
    await expect(title).toHaveValue('   ');

    const renameDialog = page.getByRole('dialog', { name: 'Rename assignment' });
    await renameDialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(renameDialog.getByRole('alert').filter({ hasText: /^Enter a title$/ })).toBeVisible();
    await expect(title).toHaveAttribute('aria-invalid', 'true');

    await skipSaveDelay(page);
    expect(saves).toEqual([]);
    expect(stringField(await api(deployment, tutor, 'GET', `/library/templates/${template.id}`, 200), 'title')).toBe(
      'Verbs',
    );
  });
});

test.describe('builder order and focus', () => {
  test('a new block takes focus on its first field', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', [instruction('First')]);
    await openBuilder(page, tutor, template.id);

    await addBlock(page, 'Long text');

    await expect(block(page, '2. Long text').getByRole('textbox', { name: 'Question', exact: true })).toBeFocused();
  });

  test('Move down in the menu follows the moved block and disappears at the bottom', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', [
      instruction('First'),
      instruction('Second'),
      instruction('Third'),
    ]);
    await openBuilder(page, tutor, template.id);
    await chooseBlockAction(page, '1. Instruction', 'Move down');

    await chooseBlockAction(page, '2. Instruction', 'Move down');

    const menu = block(page, '3. Instruction').getByRole('button', { name: 'Actions for block 3. Instruction' });
    await expect(menu).toBeFocused();
    expect(await textareaValues(page, 'Text')).toEqual(['Second', 'Third', 'First']);
  });

  test('Move up in the menu returns focus to the moved block', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', [instruction('First'), instruction('Second')]);
    await openBuilder(page, tutor, template.id);

    await chooseBlockAction(page, '2. Instruction', 'Move up');

    await expect(
      block(page, '1. Instruction').getByRole('button', { name: 'Actions for block 1. Instruction' }),
    ).toBeFocused();
    expect(await textareaValues(page, 'Text')).toEqual(['Second', 'First']);
  });

  test('the first block offers only the move direction it can perform', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', [instruction('First'), instruction('Second')]);
    await openBuilder(page, tutor, template.id);
    const first = block(page, '1. Instruction');

    await first.getByRole('button', { name: 'Actions for block 1. Instruction' }).click();

    await expect(first.getByRole('button', { name: 'Move up', exact: true })).toHaveCount(0);
    await expect(first.getByRole('button', { name: 'Move down', exact: true })).toBeVisible();
  });

  test('dragging block 3 by its handle between blocks 1 and 2 places it second and saves that order', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', threeInstructions());
    await page.setViewportSize(tallViewport);
    await openBuilder(page, tutor, template.id, { pageClock: true });
    const first = await boxOf(block(page, '1. Instruction'));
    const second = await boxOf(block(page, '2. Instruction'));
    const handle = await liftByHandle(page, block(page, '3. Instruction').locator('[data-drag-handle]'));
    await movePointerTo(page, handle, first.y + first.height);
    await placeholderTopReaches(page, second.y);
    const saved = page.waitForResponse((response) => isTemplateSave(response, template.id));

    await page.mouse.up();
    await skipSaveDelay(page);
    await saved;

    expect(await textareaValues(page, 'Text')).toEqual(['First', 'Third', 'Second']);
    await expect(placeholderOf(page)).toBeHidden();
  });

  test('dragging block 1 past the middle of the last block places it last', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', threeInstructions());
    await page.setViewportSize(tallViewport);
    await openBuilder(page, tutor, template.id, { pageClock: true });
    const first = await boxOf(block(page, '1. Instruction'));
    const third = await boxOf(block(page, '3. Instruction'));
    const handle = await liftByHandle(page, block(page, '1. Instruction').locator('[data-drag-handle]'));
    await movePointerTo(page, handle, third.y + third.height - liftDistance);
    await placeholderTopReaches(page, third.y + third.height - first.height);
    const saved = page.waitForResponse((response) => isTemplateSave(response, template.id));

    await page.mouse.up();
    await skipSaveDelay(page);
    await saved;

    expect(await textareaValues(page, 'Text')).toEqual(['Second', 'Third', 'First']);
  });

  test('dragging the last block past the middle of the first places it first', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', threeInstructions());
    await page.setViewportSize(tallViewport);
    await openBuilder(page, tutor, template.id, { pageClock: true });
    const first = await boxOf(block(page, '1. Instruction'));
    const handle = await liftByHandle(page, block(page, '3. Instruction').locator('[data-drag-handle]'));
    await movePointerTo(page, handle, first.y + liftDistance);
    await placeholderTopReaches(page, first.y);
    const saved = page.waitForResponse((response) => isTemplateSave(response, template.id));

    await page.mouse.up();
    await skipSaveDelay(page);
    await saved;

    expect(await textareaValues(page, 'Text')).toEqual(['Third', 'First', 'Second']);
  });

  test('holding a dragged block near the bottom edge scrolls a long list until it can land last', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const texts = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];
    const template = await createTemplate(deployment, tutor, 'Long order', texts.map(instruction));
    await openBuilder(page, tutor, template.id, { pageClock: true });
    const bottom = await page.evaluate(() => window.innerHeight);
    const handle = await liftByHandle(page, block(page, '1. Instruction').locator('[data-drag-handle]'));
    await movePointerTo(page, handle, bottom - liftDistance * 2);
    await placeholderReachesListEnd(page);
    const saved = page.waitForResponse((response) => isTemplateSave(response, template.id));

    await page.mouse.up();
    await skipSaveDelay(page);
    await saved;

    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    expect(await textareaValues(page, 'Text')).toEqual([...texts.slice(1), 'One']);
  });

  test('Escape during a block drag puts every block back and saves nothing', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', threeInstructions());
    await page.setViewportSize(tallViewport);
    await openBuilder(page, tutor, template.id, { pageClock: true });
    const saves = templateSaves(page, template.id);
    const first = await boxOf(block(page, '1. Instruction'));
    const second = await boxOf(block(page, '2. Instruction'));
    const handle = await liftByHandle(page, block(page, '1. Instruction').locator('[data-drag-handle]'));
    await movePointerTo(page, handle, second.y + second.height - liftDistance);
    await placeholderTopReaches(page, second.y + second.height - first.height);

    await page.keyboard.press('Escape');
    await skipSaveDelay(page);
    await afterTwoFrames(page);

    await expect(placeholderOf(page)).toBeHidden();
    await expect(block(page, '2. Instruction')).toHaveAttribute('style', '');
    expect(await boxOf(block(page, '1. Instruction'))).toEqual(first);
    expect(await textareaValues(page, 'Text')).toEqual(['First', 'Second', 'Third']);
    expect(saves).toEqual([]);
  });

  for (const kind of ['pointercancel', 'capture'] as const) {
    test(
      kind === 'pointercancel'
        ? 'a pointercancel during a block drag puts every block back and saves nothing'
        : 'losing pointer capture during a block drag puts every block back and saves nothing',
      async ({ page, deployment }) => {
        const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
        const template = await createTemplate(deployment, tutor, 'Order', threeInstructions());
        await page.setViewportSize(tallViewport);
        await openBuilder(page, tutor, template.id, { pageClock: true });
        const saves = templateSaves(page, template.id);
        const first = await boxOf(block(page, '1. Instruction'));
        const second = await boxOf(block(page, '2. Instruction'));
        const dragHandle = block(page, '1. Instruction').locator('[data-drag-handle]');
        await dragHandle.evaluate((element): void => {
          element.addEventListener(
            'pointerdown',
            (event): void => {
              if (event instanceof PointerEvent) element.setAttribute('data-test-pointer', String(event.pointerId));
            },
            { once: true },
          );
        });
        const handle = await liftByHandle(page, dragHandle);
        await movePointerTo(page, handle, second.y + second.height - liftDistance);
        await placeholderTopReaches(page, second.y + second.height - first.height);

        await dragHandle.evaluate((element, operation): void => {
          const pointerId = Number(element.getAttribute('data-test-pointer'));
          if (operation === 'capture') element.releasePointerCapture(pointerId);
          else element.dispatchEvent(new PointerEvent('pointercancel', { pointerId, bubbles: true }));
        }, kind);
        await page.mouse.up();
        await skipSaveDelay(page);
        await afterTwoFrames(page);

        await expect(placeholderOf(page)).toBeHidden();
        await expect(block(page, '2. Instruction')).toHaveAttribute('style', '');
        expect(await boxOf(block(page, '1. Instruction'))).toEqual(first);
        expect(await textareaValues(page, 'Text')).toEqual(['First', 'Second', 'Third']);
        expect(saves).toEqual([]);
      },
    );
  }

  test('a block drag released where it started changes nothing and saves nothing', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', threeInstructions());
    await page.setViewportSize(tallViewport);
    await openBuilder(page, tutor, template.id, { pageClock: true });
    const saves = templateSaves(page, template.id);
    await liftByHandle(page, block(page, '2. Instruction').locator('[data-drag-handle]'));

    await page.mouse.up();
    await skipSaveDelay(page);
    await afterTwoFrames(page);

    await expect(placeholderOf(page)).toBeHidden();
    expect(await textareaValues(page, 'Text')).toEqual(['First', 'Second', 'Third']);
    expect(saves).toEqual([]);
  });

  test('a block drag keeps focus in a field of the moved block', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', threeInstructions());
    await page.setViewportSize(tallViewport);
    await openBuilder(page, tutor, template.id);
    await block(page, '1. Instruction').getByRole('textbox', { name: 'Text', exact: true }).focus();
    const third = await boxOf(block(page, '3. Instruction'));
    const handle = await liftByHandle(page, block(page, '1. Instruction').locator('[data-drag-handle]'));
    await movePointerTo(page, handle, third.y + third.height - liftDistance);
    await placeholderReachesListEnd(page);

    await page.mouse.up();

    const moved = block(page, '3. Instruction').getByRole('textbox', { name: 'Text', exact: true });
    await expect(moved).toHaveValue('First');
    await expect(moved).toBeFocused();
  });

  test('a block drag keeps focus in a field of a block it moves aside', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', threeInstructions());
    await page.setViewportSize(tallViewport);
    await openBuilder(page, tutor, template.id);
    await block(page, '2. Instruction').getByRole('textbox', { name: 'Text', exact: true }).focus();
    const first = await boxOf(block(page, '1. Instruction'));
    const handle = await liftByHandle(page, block(page, '3. Instruction').locator('[data-drag-handle]'));
    await movePointerTo(page, handle, first.y + liftDistance);
    await placeholderTopReaches(page, first.y);

    await page.mouse.up();

    const aside = block(page, '3. Instruction').getByRole('textbox', { name: 'Text', exact: true });
    await expect(aside).toHaveValue('Second');
    await expect(aside).toBeFocused();
  });

  test('a block drag keeps focus where it was', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', threeInstructions());
    await page.setViewportSize(tallViewport);
    await openBuilder(page, tutor, template.id);
    await renameAssignmentButton(page).focus();
    const second = await boxOf(block(page, '2. Instruction'));
    const handle = await liftByHandle(page, block(page, '1. Instruction').locator('[data-drag-handle]'));
    await movePointerTo(page, handle, second.y + second.height - liftDistance);

    await page.mouse.up();

    await expect(block(page, '2. Instruction').getByRole('textbox', { name: 'Text', exact: true })).toHaveValue(
      'First',
    );
    await expect(renameAssignmentButton(page)).toBeFocused();
  });

  test('a drag of outside text over a block is left to the browser', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', [instruction('First'), instruction('Second')]);
    await openBuilder(page, tutor, template.id);

    const taken = await dropIsTaken(block(page, '2. Instruction').getByRole('heading'), 'dragover', 'text/plain');

    expect(taken).toBe(false);
  });

  test('a native drag of any data over a block is left to the browser', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', [instruction('First'), instruction('Second')]);
    await openBuilder(page, tutor, template.id);

    const taken = await dropIsTaken(
      block(page, '2. Instruction').getByRole('heading'),
      'dragover',
      'application/x-ovc-block',
    );

    expect(taken).toBe(false);
  });

  test('a text dropped into a block field is left to the browser', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', [instruction('First'), instruction('Second')]);
    await openBuilder(page, tutor, template.id);

    const taken = await dropIsTaken(
      block(page, '2. Instruction').getByRole('textbox', { name: 'Text', exact: true }),
      'drop',
      'text/plain',
    );

    expect(taken).toBe(false);
    expect(await textareaValues(page, 'Text')).toEqual(['First', 'Second']);
  });

  test('the block handle starts no native drag that could carry text', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Order', [instruction('First'), instruction('Second')]);
    await openBuilder(page, tutor, template.id);

    const draggable = await block(page, '2. Instruction')
      .locator('[data-drag-handle]')
      .evaluate((handle) => handle instanceof HTMLElement && handle.draggable);

    expect(draggable).toBe(false);
  });

  test('Duplicate copies a block with fresh identifiers and focuses the copy', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Copies', [singleChoice('Past of go?', ['went', 'goed'])]);
    await openBuilder(page, tutor, template.id, { pageClock: true });
    const saved = page.waitForResponse((response) => isTemplateSave(response, template.id));

    await chooseBlockAction(page, '1. Single choice', 'Duplicate');
    await skipSaveDelay(page);
    await saved;

    await expect(block(page, '2. Single choice').getByRole('textbox', { name: 'Question', exact: true })).toBeFocused();
    const [original, copy] = await savedBlocks(deployment, tutor, template.id);
    expect(copy?.id).not.toBe(original?.id);
    expect(copy?.optionTexts).toEqual(original?.optionTexts);
    expect(copy?.optionIds.filter((id) => original?.optionIds.includes(id) === true)).toEqual([]);
  });

  test('Delete focuses the heading of the block that took its place', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Removals', [
      instruction('First'),
      instruction('Second'),
      instruction('Third'),
    ]);
    await openBuilder(page, tutor, template.id);

    await deleteBlock(page, '2. Instruction');

    await expect(block(page, '2. Instruction').getByRole('heading', { level: 2 })).toBeFocused();
    expect(await textareaValues(page, 'Text')).toEqual(['First', 'Third']);
  });

  test('deleting the last block focuses the heading of the block before it', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Removals', [instruction('First'), instruction('Second')]);
    await openBuilder(page, tutor, template.id);

    await deleteBlock(page, '2. Instruction');

    await expect(block(page, '1. Instruction').getByRole('heading', { level: 2 })).toBeFocused();
  });

  test('deleting the only block focuses the add trigger', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Removals', [instruction('First')]);
    await openBuilder(page, tutor, template.id, { pageClock: true });

    await deleteBlock(page, '1. Instruction');
    await skipSaveDelay(page);

    await expect(addTrigger(page)).toBeFocused();
  });

  test('Add option focuses the new option', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Options', [
      singleChoice('Past of go?', ['went', 'goed']),
    ]);
    await openBuilder(page, tutor, template.id);
    const question = block(page, '1. Single choice');

    await question.getByRole('button', { name: 'Add option', exact: true }).click();

    await expect(question.getByRole('textbox', { name: 'Option 3', exact: true })).toBeFocused();
  });

  test('a removed option passes focus to the option after it', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Options', [
      singleChoice('Past of go?', ['went', 'goed']),
    ]);
    await openBuilder(page, tutor, template.id);
    const question = block(page, '1. Single choice');

    await question.getByRole('button', { name: 'Remove option 1', exact: true }).click();

    await expect(question.getByRole('textbox', { name: 'Option 1', exact: true })).toBeFocused();
    await expect(question.getByRole('textbox', { name: 'Option 1', exact: true })).toHaveValue('goed');
  });

  test('removing the last option passes focus to the option before it', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Options', [
      singleChoice('Past of go?', ['went', 'goed']),
    ]);
    await openBuilder(page, tutor, template.id);
    const question = block(page, '1. Single choice');

    await question.getByRole('button', { name: 'Remove option 2', exact: true }).click();

    await expect(question.getByRole('textbox', { name: 'Option 1', exact: true })).toBeFocused();
  });

  test('removing the only option passes focus to Add option', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Options', [singleChoice('Past of go?', ['went'])]);
    await openBuilder(page, tutor, template.id);
    const question = block(page, '1. Single choice');

    await question.getByRole('button', { name: 'Remove option 1', exact: true }).click();

    await expect(question.getByRole('button', { name: 'Add option', exact: true })).toBeFocused();
  });

  test('a removed accepted answer passes focus to the answer field', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Answers', [shortText('Past of go?', ['went', 'gone'])]);
    await openBuilder(page, tutor, template.id);
    const question = block(page, '1. Short text');

    await question.getByRole('button', { name: 'Remove the answer went', exact: true }).click();

    await expect(question.getByRole('textbox', { name: 'New accepted answer', exact: true })).toBeFocused();
    await expect(question.getByRole('button', { name: /^Remove the answer/ })).toHaveCount(1);
    await expect(question.getByRole('button', { name: /^Remove the answer/ })).toHaveAccessibleName(
      'Remove the answer gone',
    );
  });
});

test.describe('builder material picker', () => {
  test('adding a material block opens the picker on its search field', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Materials');
    await openBuilder(page, tutor, template.id);

    await addBlock(page, 'Material');

    await expect(dialog(page).getByRole('searchbox', { name: 'Search the library', exact: true })).toBeFocused();
  });

  test('the picker clear button empties the field, keeps focus in it and then hides', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const folderId = await createFolder(deployment, tutor, 'Grammar');
    await createMaterial(deployment, tutor, 'Irregular verbs', folderId);
    const template = await createTemplate(deployment, tutor, 'Materials');
    await openBuilder(page, tutor, template.id);
    await addBlock(page, 'Material');
    const search = dialog(page).getByRole('searchbox', { name: 'Search the library', exact: true });
    await search.fill('Irregular');
    await dialog(page)
      .getByRole('button', { name: /^Irregular verbs/ })
      .waitFor();

    await dialog(page).getByRole('button', { name: 'Clear the search', exact: true }).click();

    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await expect(dialog(page).getByRole('button', { name: 'Clear the search', exact: true })).toHaveCount(0);
    await expect(dialog(page).getByRole('button', { name: 'Grammar', exact: true })).toBeVisible();
  });

  test('opening a folder in the picker moves focus to the picker heading', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const folderId = await createFolder(deployment, tutor, 'Grammar');
    await createMaterial(deployment, tutor, 'Irregular verbs', folderId);
    const template = await createTemplate(deployment, tutor, 'Materials');
    await openBuilder(page, tutor, template.id);
    await addBlock(page, 'Material');

    await dialog(page).getByRole('button', { name: 'Grammar', exact: true }).click();

    await expect(dialog(page).getByRole('heading', { name: 'Choose a material', exact: true })).toBeFocused();
    await expect(dialog(page).getByRole('button', { name: /^Irregular verbs/ })).toBeVisible();
  });

  test('choosing a material inserts the block and focuses Change material', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createMaterial(deployment, tutor, 'Verb table', null);
    const template = await createTemplate(deployment, tutor, 'Materials', [instruction('Read it.')]);
    await openBuilder(page, tutor, template.id);
    await addBlock(page, 'Material');

    await dialog(page)
      .getByRole('button', { name: /^Verb table/ })
      .click();

    const material = block(page, '2. Material');
    await expect(material.getByRole('button', { name: 'Change material', exact: true })).toBeFocused();
    await expect(material.getByText('Verb table.pdf')).toBeVisible();
  });

  test("the save answer that brings a chosen material its download link keeps the material block's height, and the add bar's Material opens the picker", async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createMaterial(deployment, tutor, 'Verb table', null);
    const template = await createTemplate(deployment, tutor, 'Materials', [instruction('Read it.')]);
    await openBuilder(page, tutor, template.id);
    const releaseSave = await holdSaves(page, template.id);
    await addBlock(page, 'Material');
    await dialog(page)
      .getByRole('button', { name: /^Verb table/ })
      .click();
    const material = block(page, '2. Material');
    await material.getByRole('link', { name: 'Download', exact: true, disabled: true }).waitFor();
    const heightBeforeAnswer = (await layoutBox(material)).height;
    await releaseSave();
    await material.getByRole('link', { name: 'Download', exact: true, disabled: false }).waitFor();

    await addBlock(page, 'Material');

    expect((await layoutBox(material)).height).toBe(heightBeforeAnswer);
    await expect(dialog(page)).toBeVisible();
  });

  test('focus on the unavailable Download stays on it when the save answer makes it a link', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createMaterial(deployment, tutor, 'Verb table', null);
    const template = await createTemplate(deployment, tutor, 'Materials', [instruction('Read it.')]);
    await openBuilder(page, tutor, template.id);
    const releaseSave = await holdSaves(page, template.id);
    await addBlock(page, 'Material');
    await dialog(page)
      .getByRole('button', { name: /^Verb table/ })
      .click();
    const material = block(page, '2. Material');
    await material.getByRole('link', { name: 'Download', exact: true, disabled: true }).focus();

    await releaseSave();

    await expect(material.getByRole('link', { name: 'Download', exact: true, disabled: false })).toBeFocused();
  });

  test('opening a path entry in the picker moves focus to the picker heading', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const grammar = await createFolder(deployment, tutor, 'Grammar');
    const verbs = await createFolder(deployment, tutor, 'Verbs', grammar);
    await createFolder(deployment, tutor, 'Irregular', verbs);
    const template = await createTemplate(deployment, tutor, 'Materials');
    await openBuilder(page, tutor, template.id);
    await addBlock(page, 'Material');
    await dialog(page).getByRole('button', { name: 'Grammar', exact: true }).click();
    await dialog(page).getByRole('button', { name: 'Verbs', exact: true }).click();
    await dialog(page).getByRole('button', { name: 'Irregular', exact: true }).waitFor();

    await dialog(page)
      .getByRole('navigation', { name: 'Folder path' })
      .getByRole('button', { name: 'Grammar', exact: true })
      .click();

    await expect(dialog(page).getByRole('heading', { name: 'Choose a material', exact: true })).toBeFocused();
    await expect(dialog(page).getByRole('button', { name: 'Verbs', exact: true })).toBeVisible();
  });

  test('Show more in the picker focuses the first new material', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await inSeedBatches(30, (index) =>
      createTemplate(deployment, tutor, `A quiz ${String(index + 1).padStart(2, '0')}`),
    );
    await createMaterial(deployment, tutor, 'Zebra notes', null);
    const template = await createTemplate(deployment, tutor, 'B builder');
    await openBuilder(page, tutor, template.id);
    await addBlock(page, 'Material');

    await dialog(page).getByRole('button', { name: 'Show more', exact: true }).click();

    await expect(dialog(page).getByRole('button', { name: /^Zebra notes/ })).toBeFocused();
  });

  test('Change material opens the picker and returns focus to itself after a choice', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const first = await createMaterial(deployment, tutor, 'Verb table', null);
    await createMaterial(deployment, tutor, 'Noun table', null);
    const template = await createTemplate(deployment, tutor, 'Materials', [
      { id: randomUUID(), type: 'material', material_id: first },
    ]);
    await openBuilder(page, tutor, template.id);
    const material = block(page, '1. Material');
    await material.getByRole('button', { name: 'Change material', exact: true }).click();

    await dialog(page)
      .getByRole('button', { name: /^Noun table/ })
      .click();

    await expect(material.getByRole('button', { name: 'Change material', exact: true })).toBeFocused();
    await expect(material.getByText('Noun table.pdf')).toBeVisible();
  });

  const pickerDismissals: readonly [string, (page: Page) => Promise<void>][] = [
    ['Cancel', (page): Promise<void> => dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click()],
    ['Escape', (page): Promise<void> => page.keyboard.press('Escape')],
  ];

  for (const [dismissal, dismiss] of pickerDismissals) {
    test(`Change material dismissed with ${dismissal} keeps the material and returns focus to itself`, async ({
      page,
      deployment,
    }) => {
      const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
      const first = await createMaterial(deployment, tutor, 'Verb table', null);
      await createMaterial(deployment, tutor, 'Noun table', null);
      const template = await createTemplate(deployment, tutor, 'Materials', [
        { id: randomUUID(), type: 'material', material_id: first },
      ]);
      await openBuilder(page, tutor, template.id);
      const material = block(page, '1. Material');
      await material.getByRole('button', { name: 'Change material', exact: true }).click();
      await dialog(page)
        .getByRole('button', { name: /^Noun table/ })
        .waitFor();

      await dismiss(page);

      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(material.getByRole('button', { name: 'Change material', exact: true })).toBeFocused();
      await expect(material.getByText('Verb table.pdf')).toBeVisible();
    });
  }

  test('cancelling the picker of a new block inserts nothing and returns focus to the add trigger', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Materials');
    await openBuilder(page, tutor, template.id);
    await addBlock(page, 'Material');
    await dialog(page).getByText('No materials here').waitFor();

    await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click();

    await expect(addTrigger(page)).toBeFocused();
    await expect(page.getByRole('region', { name: /Material$/ })).toHaveCount(0);
  });
});

test.describe('builder pictures', () => {
  test('a prompt picture uploads and shows once the assignment is saved', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Pictures', [singleChoice('Which?', ['a', 'b'])]);
    await openBuilder(page, tutor, template.id);
    const question = block(page, '1. Single choice');

    const chooser = page.waitForEvent('filechooser');
    await question.getByRole('button', { name: 'Add picture to the prompt', exact: true }).click();
    await (await chooser).setFiles({ name: 'dot.png', mimeType: 'image/png', buffer: pictureBytes });
    const picture = question.getByRole('img', { name: 'dot.png', exact: true });
    await picture.waitFor();

    await expect
      .poll(() => picture.evaluate((image) => image instanceof HTMLImageElement && image.naturalWidth))
      .toBe(1);
    expect(await pictureCount(deployment, tutor, template.id)).toBe(1);
  });

  test('the detach button stays in the top right corner of both portrait and landscape previews', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const pictures = [
      {
        name: 'portrait.png',
        width: 8,
        height: 24,
        png: 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAYCAAAAADisuPMAAAAD0lEQVR4nGNogAKG4cUAAIMwYAHbEWOGAAAAAElFTkSuQmCC',
      },
      {
        name: 'landscape.png',
        width: 32,
        height: 8,
        png: 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAICAAAAAC97qJzAAAAD0lEQVR4nGNoIAAYRoYCAATmgAETmYTJAAAAAElFTkSuQmCC',
      },
    ];
    const ids: string[] = [];
    for (const picture of pictures) {
      ids.push(
        await upload(deployment, tutor, 'prompt_image', {
          name: picture.name,
          type: 'image/png',
          bytes: Buffer.from(picture.png, 'base64'),
        }),
      );
    }
    await page.setViewportSize({ width: 360, height: 900 });
    const template = await createTemplate(deployment, tutor, 'Picture frames', [
      { ...singleChoice('Which?', ['a', 'b']), image_ids: ids },
    ]);

    await openBuilder(page, tutor, template.id);

    const question = block(page, '1. Single choice');
    for (const picture of pictures) {
      const preview = question.getByRole('img', { name: picture.name, exact: true });
      await expect
        .poll(() =>
          preview.evaluate((image) =>
            image instanceof HTMLImageElement ? [image.naturalWidth, image.naturalHeight] : [],
          ),
        )
        .toEqual([picture.width, picture.height]);
      const label = `Detach picture ${picture.name}`;
      const detach = question.getByRole('button', { name: label, exact: true });
      await detach.focus();
      const tooltip = question.getByText(label, { exact: true });
      await expect(tooltip).toBeVisible();
      const { tip, frame, button } = await detach.evaluate((element) => {
        const picture = element.closest('li')?.querySelector('img');
        const hint = element.parentElement?.querySelector('[data-tooltip]');
        if (!picture || !hint) throw new Error('The picture and its visible tooltip must share the detach control');
        function bounds(node: Element): { x: number; y: number; width: number; height: number } {
          const { x, y, width, height } = node.getBoundingClientRect();
          return { x, y, width, height };
        }
        return {
          tip: bounds(hint),
          frame: bounds(picture),
          button: bounds(element),
        };
      });
      expect(tip.x).toBeGreaterThanOrEqual(0);
      expect(tip.x + tip.width).toBeLessThanOrEqual(360);
      expect(button.y).toBeCloseTo(frame.y, 0);
      expect(button.x + button.width).toBeCloseTo(frame.x + frame.width, 0);
      expect(button.x).toBeGreaterThanOrEqual(frame.x);
      expect(button.y + button.height).toBeLessThanOrEqual(frame.y + frame.height);
    }
  });

  test('removing a prompt picture focuses Add picture to the prompt', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const pictureId = await upload(deployment, tutor, 'prompt_image', {
      name: 'dot.png',
      type: 'image/png',
      bytes: pictureBytes,
    });
    const template = await createTemplate(deployment, tutor, 'Pictures', [
      { ...singleChoice('Which?', ['a', 'b']), image_ids: [pictureId] },
    ]);
    await openBuilder(page, tutor, template.id);
    const question = block(page, '1. Single choice');

    await question.getByRole('button', { name: 'Detach picture dot.png', exact: true }).press('Enter');

    await expect(question.getByRole('button', { name: 'Add picture to the prompt', exact: true })).toBeFocused();
    await expect(question.getByRole('img')).toHaveCount(0);
  });

  test('removing a prompt picture focuses the Remove of the picture after it', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const pictures = [
      await upload(deployment, tutor, 'prompt_image', { name: 'one.png', type: 'image/png', bytes: pictureBytes }),
      await upload(deployment, tutor, 'prompt_image', { name: 'two.png', type: 'image/png', bytes: pictureBytes }),
      await upload(deployment, tutor, 'prompt_image', { name: 'three.png', type: 'image/png', bytes: pictureBytes }),
    ];
    const template = await createTemplate(deployment, tutor, 'Pictures', [
      { ...singleChoice('Which?', ['a', 'b']), image_ids: pictures },
    ]);
    await openBuilder(page, tutor, template.id);
    const question = block(page, '1. Single choice');

    const group = question.getByRole('group', { name: 'Prompt image', exact: true });
    const add = group.getByRole('button', { name: 'Add picture to the prompt', exact: true });
    await expect(group.getByRole('listitem').last().getByRole('button')).toHaveAccessibleName(
      'Add picture to the prompt',
    );
    await expect(add).toBeDisabled();
    await expect(group.locator('input[type="file"]')).toBeDisabled();
    const tile = await boxOf(add);
    expect(tile.width).toBeGreaterThanOrEqual(44);
    expect(tile.height).toBeGreaterThanOrEqual(44);
    await expect(add).toHaveText('Add picture');

    await question.getByRole('button', { name: 'Detach picture one.png', exact: true }).press('Space');

    await expect(add).toBeEnabled();
    await expect(group.locator('input[type="file"]')).toBeEnabled();
    await expect(question.getByRole('button', { name: 'Detach picture two.png', exact: true })).toBeFocused();
  });

  test('closing a picture refusal returns focus to Add picture to the prompt', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Pictures', [singleChoice('Which?', ['a', 'b'])]);
    await openBuilder(page, tutor, template.id);
    const question = block(page, '1. Single choice');
    const chooser = page.waitForEvent('filechooser');
    await question.getByRole('button', { name: 'Add picture to the prompt', exact: true }).click();
    await (await chooser).setFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes') });
    await question.getByRole('alert').waitFor();

    await question.getByRole('button', { name: 'Close', exact: true }).click();

    await expect(question.getByRole('button', { name: 'Add picture to the prompt', exact: true })).toBeFocused();
    await expect(question.getByRole('alert')).toHaveCount(0);
  });

  test('a file that is not a picture is refused before it is sent, with focus on the refusal', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Pictures', [singleChoice('Which?', ['a', 'b'])]);
    await openBuilder(page, tutor, template.id);
    const question = block(page, '1. Single choice');
    const chooser = page.waitForEvent('filechooser');
    await question.getByRole('button', { name: 'Add picture to the prompt', exact: true }).click();

    await (await chooser).setFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes') });

    await expect(question.getByRole('alert')).toHaveText('This file type is not allowed here');
    await expect(question.getByRole('alert')).toBeFocused();
  });

  test('an unconfirmed tutor builds questions without prompt pictures', async ({ page, deployment }) => {
    const tutor = newTestAccount('Unconfirmed tutor');
    await registerTutor(deployment, tutor, 'en');
    const template = await createTemplate(deployment, tutor, 'Drafts');
    await openBuilder(page, tutor, template.id);

    await addBlock(page, 'Single choice');

    await expect(block(page, '1. Single choice').getByRole('textbox', { name: 'Question', exact: true })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Add picture to the prompt', exact: true })).toHaveCount(0);
  });
});

test.describe('builder preview', () => {
  test('the preview opens on Close and holds no key, explanation or points in its DOM or its response', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await sentinelTemplate(deployment, tutor);
    await openBuilder(page, tutor, template.id);
    const studentView = page.waitForResponse(
      (response) => new URL(response.url()).pathname === `/api/v1/library/templates/${template.id}/student-view`,
    );

    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    const responseText = await (await studentView).text();

    const preview = dialog(page);
    await expect(preview.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
    await expect(preview.locator('ol > li')).toHaveCount(8);
    await expect(preview.getByRole('img', { name: 'dot.png', exact: true })).toBeVisible();
    await expect(preview.getByRole('link', { name: 'Verb table', exact: true })).toBeVisible();
    const previewText = await preview.innerText();
    const previewMarkup = await preview.innerHTML();
    for (const sentinel of [sentinels.answer, sentinels.explanation, sentinels.value, sentinels.tolerance]) {
      expect(responseText).not.toContain(sentinel);
      expect(previewText).not.toContain(sentinel);
      expect(previewMarkup).not.toContain(sentinel);
    }
    expect(previewText).not.toContain(String(sentinels.points));
    for (const key of ['"correct"', '"accepted_answers"', '"explanation"', '"points"', '"scoring"', '"max_points"']) {
      expect(responseText).not.toContain(key);
    }
  });

  test('a picture taller than the picture limit keeps its proportions in the preview', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const pictureId = await upload(deployment, tutor, 'prompt_image', {
      name: 'tall.png',
      type: 'image/png',
      bytes: tallPicture.bytes,
    });
    const template = await createTemplate(deployment, tutor, 'Tall picture', [
      { ...singleChoice('Which?', ['a', 'b']), image_ids: [pictureId] },
    ]);
    await openBuilder(page, tutor, template.id);

    await page.getByRole('button', { name: 'Preview', exact: true }).click();

    const picture = dialog(page).getByRole('img', { name: 'tall.png', exact: true });
    await expect
      .poll(() => picture.evaluate((image) => image instanceof HTMLImageElement && image.naturalWidth))
      .toBe(tallPicture.width);
    const box = await picture.evaluate((image) => ({ width: image.clientWidth, height: image.clientHeight }));
    expect(box.height).toBeLessThanOrEqual(pictureMaxHeight);
    expect(box.width / box.height).toBeCloseTo(tallPicture.width / tallPicture.height, 2);
  });

  test('a picture taller than the picture limit reserves its proportional box before it loads', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const pictureId = await upload(deployment, tutor, 'prompt_image', {
      name: 'tall.png',
      type: 'image/png',
      bytes: tallPicture.bytes,
    });
    const template = await createTemplate(deployment, tutor, 'Tall picture', [
      { ...singleChoice('Which?', ['a', 'b']), image_ids: [pictureId] },
    ]);
    const downloads = await holdFileDownloads(page);
    await openBuilder(page, tutor, template.id);

    await page.getByRole('button', { name: 'Preview', exact: true }).click();

    await downloads.firstHeld;
    const picture = dialog(page).getByRole('img', { name: 'tall.png', exact: true });
    const box = await picture.evaluate((image) => ({
      loaded: image instanceof HTMLImageElement && image.naturalWidth > 0,
      width: image.clientWidth,
      height: image.clientHeight,
    }));
    downloads.release();
    expect(box.loaded).toBe(false);
    expect(box.height).toBeGreaterThan(0);
    expect(box.height).toBeLessThanOrEqual(pictureMaxHeight);
    expect(Math.abs(box.width - (box.height * tallPicture.width) / tallPicture.height)).toBeLessThanOrEqual(
      pictureBorderAllowance,
    );
    await expect
      .poll(() => picture.evaluate((image) => image instanceof HTMLImageElement && image.naturalWidth))
      .toBe(tallPicture.width);
  });

  test('the preview frame switches to the phone width', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Frames', [instruction('Read it.')]);
    await openBuilder(page, tutor, template.id);
    await page.getByRole('button', { name: 'Preview', exact: true }).click();

    await dialog(page).getByRole('button', { name: 'Phone', exact: true }).click();

    await expect(dialog(page).getByRole('button', { name: 'Phone', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(dialog(page).locator('[data-preview-frame="phone"]')).toBeVisible();
  });

  test('closing the preview returns focus to Preview', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Frames', [instruction('Read it.')]);
    await openBuilder(page, tutor, template.id);
    await page.getByRole('button', { name: 'Preview', exact: true }).click();

    await dialog(page).getByRole('button', { name: 'Close', exact: true }).click();

    await expect(page.getByRole('button', { name: 'Preview', exact: true })).toBeFocused();
  });
});

test.describe('builder preview on a phone', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('the preview fills the screen at its top on its heading, chooses the phone width and puts Close in its header above the frame', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const longText = 'Read every line of this instruction slowly and aloud before answering. '.repeat(12);
    const template = await createTemplate(
      deployment,
      tutor,
      'Frames',
      Array.from({ length: 5 }, () => instruction(longText)),
    );
    await openBuilder(page, tutor, template.id);

    await page.getByRole('button', { name: 'Preview', exact: true }).click();

    const close = dialog(page).getByRole('button', { name: 'Close', exact: true });
    await expect(dialog(page).getByRole('heading', { name: 'Preview', exact: true })).toBeFocused();
    await expect(dialog(page).getByRole('button', { name: 'Phone', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(await layoutBox(dialog(page))).toEqual({ x: 0, y: 0, width: 360, height: 780 });
    const frame = await layoutBox(dialog(page).locator('[data-preview-frame="phone"]'));
    const closeBox = await layoutBox(close);
    expect(closeBox.y + closeBox.height).toBeLessThanOrEqual(frame.y);
    const scroll = await dialog(page).evaluate((element) => ({
      top: element.scrollTop,
      overflow: element.scrollHeight - element.clientHeight,
    }));
    expect(scroll.overflow).toBeGreaterThan(0);
    expect(scroll.top).toBe(0);
  });

  test('widening the window across 768 px with Close focused keeps focus on Close', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Frames', [instruction('Read it.')]);
    await openBuilder(page, tutor, template.id);
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await dialog(page).getByRole('button', { name: 'Close', exact: true }).focus();

    await page.setViewportSize({ width: 1024, height: 780 });

    await expect(dialog(page).getByRole('button', { name: 'Close', exact: true })).toBeFocused();
  });

  test('a press on Preview keeps the page still until it is released, so it opens the preview', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Frames', [instruction('Read it.')]);
    await openBuilder(page, tutor, template.id);
    await pageSettled(page);
    const preview = await layoutBox(page.getByRole('button', { name: 'Preview', exact: true }));
    const scrollBeforePress = await page.evaluate(() => window.scrollY);

    await page.mouse.move(preview.x + preview.width / 2, preview.y + preview.height / 2);
    await page.mouse.down();
    await afterTwoFrames(page);
    const scrollDuringPress = await page.evaluate(() => window.scrollY);
    await page.mouse.up();

    expect(scrollDuringPress).toBe(scrollBeforePress);
    await expect(dialog(page).getByRole('heading', { name: 'Preview', exact: true })).toBeFocused();
  });

  test('Close in the phone preview’s header returns focus to Preview', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createTemplate(deployment, tutor, 'Frames', [instruction('Read it.')]);
    await openBuilder(page, tutor, template.id);
    await page.getByRole('button', { name: 'Preview', exact: true }).click();

    await dialog(page).getByRole('button', { name: 'Close', exact: true }).click();

    await expect(dialog(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Preview', exact: true })).toBeFocused();
  });
});

let currentBuilderRecord: BuilderRecord | null = null;

function reportBuilderRecordOnFailure({ page }: { readonly page: Page }, testInfo: TestInfo): void {
  if (currentBuilderRecord !== null && testInfo.status !== testInfo.expectedStatus) {
    const path = redactPath(new URL(page.url()).pathname);
    console.log(`builder-record ${testInfo.title} at ${path}: ${currentBuilderRecord.report()}`);
  }
  currentBuilderRecord = null;
}

test.afterEach(({ page }, testInfo) => {
  reportBuilderRecordOnFailure({ page }, testInfo);
});

test.describe('Maria in Russian', () => {
  test.use({ locale: 'ru-RU', timezoneId: 'Europe/Moscow', colorScheme: 'light' });

  test('pilot-2 › step 5 Maria builds Past simple, week 1 from the library and previews it without keys', async ({
    page,
    deployment,
    control,
  }) => {
    const maria = await signUpAndConfirmTutor(deployment, 'Мария', 'ru');
    await installPageClock(page, { pageClock: true });
    await signInThroughTheApi(page, maria);
    currentBuilderRecord = await installBuilderRecord(page);
    await page.goto('/homework/library');
    await page.getByRole('heading', { level: 1, name: 'Библиотека' }).waitFor();

    await chooseFromPageMenu(page, 'Другие действия с библиотекой', 'Новая папка');
    await dialog(page).getByRole('textbox', { name: 'Название папки' }).fill('Grammar');
    await dialog(page).getByRole('button', { name: 'Создать', exact: true }).click();
    await page.getByRole('table', { name: 'Содержимое библиотеки' }).getByRole('link', { name: 'Grammar' }).click();
    const chooser = page.waitForEvent('filechooser');
    await chooseFromPageMenu(page, 'Другие действия с библиотекой', 'Загрузить материал');
    await (await chooser).setFiles({ name: 'Irregular verbs.pdf', mimeType: 'application/pdf', buffer: documentBytes });
    await dialog(page).getByText('Файл загружен: Irregular verbs.pdf').waitFor();
    await dialog(page).getByRole('button', { name: 'Сохранить', exact: true }).click();
    await page
      .getByRole('table', { name: 'Содержимое библиотеки' })
      .getByRole('button', { name: 'Irregular verbs', exact: true })
      .waitFor();
    await page.getByRole('navigation', { name: 'Путь к папке' }).getByRole('link', { name: 'Все папки' }).click();
    await chooseFromPageMenu(page, 'Другие действия с библиотекой', 'Пустой шаблон');
    await expect(page.getByRole('heading', { level: 1, name: 'Новое задание' })).toBeFocused();

    await editInItsOwnSaveWindow(control, () => renameAssignment(page, 'Past simple, week 1', 'ru'));
    await editInItsOwnSaveWindow(control, () => addBlock(page, 'Инструкция', 'Добавить блок'));
    await editInItsOwnSaveWindow(control, () =>
      block(page, '1. Инструкция')
        .getByRole('textbox', { name: 'Текст', exact: true })
        .fill('Повторите таблицу и ответьте на вопросы.'),
    );
    await editInItsOwnSaveWindow(control, () => addBlock(page, 'Материал', 'Добавить блок'));
    await editInItsOwnSaveWindow(control, () =>
      dialog(page).getByRole('searchbox', { name: 'Поиск по библиотеке' }).fill('Irregular'),
    );
    await editInItsOwnSaveWindow(control, () =>
      dialog(page)
        .getByRole('button', { name: /^Irregular verbs/ })
        .click(),
    );
    await expect(block(page, '2. Материал').getByRole('button', { name: 'Заменить материал' })).toBeFocused();

    await editInItsOwnSaveWindow(control, () => addBlock(page, 'Один вариант', 'Добавить блок'));
    const single = block(page, '3. Один вариант');
    await editInItsOwnSaveWindow(control, () =>
      single.getByRole('textbox', { name: 'Вопрос', exact: true }).fill('Прошедшее время от go?'),
    );
    await editInItsOwnSaveWindow(control, () =>
      single.getByRole('textbox', { name: 'Вариант 1', exact: true }).fill('goed'),
    );
    await editInItsOwnSaveWindow(control, () =>
      single.getByRole('textbox', { name: 'Вариант 2', exact: true }).fill('went'),
    );
    await editInItsOwnSaveWindow(control, () =>
      single.getByRole('radio', { name: 'Верный: вариант 2', exact: true }).check(),
    );
    await editInItsOwnSaveWindow(control, () => single.getByRole('textbox', { name: 'Баллы', exact: true }).fill('2'));
    await editInItsOwnSaveWindow(control, () => single.getByRole('button', { name: 'Пояснение', exact: true }).click());
    await editInItsOwnSaveWindow(control, () =>
      single.getByRole('textbox', { name: 'Пояснение', exact: true }).fill('Неправильный глагол go: went.'),
    );

    await editInItsOwnSaveWindow(control, () => addBlock(page, 'Короткий ответ', 'Добавить блок'));
    const short = block(page, '4. Короткий ответ');
    await editInItsOwnSaveWindow(control, () =>
      short.getByRole('textbox', { name: 'Вопрос', exact: true }).fill('Напишите прошедшее время от go.'),
    );
    await editInItsOwnSaveWindow(control, () =>
      short.getByRole('textbox', { name: 'Новый правильный ответ', exact: true }).fill('went'),
    );
    await editInItsOwnSaveWindow(control, () =>
      short.getByRole('button', { name: 'Добавить ответ', exact: true }).click(),
    );
    await editInItsOwnSaveWindow(control, () => short.getByRole('textbox', { name: 'Баллы', exact: true }).fill('2'));
    await editInItsOwnSaveWindow(control, () => short.getByRole('button', { name: 'Пояснение', exact: true }).click());
    await editInItsOwnSaveWindow(control, () =>
      short.getByRole('textbox', { name: 'Пояснение', exact: true }).fill('Форма went не образуется по правилу.'),
    );

    await editInItsOwnSaveWindow(control, () => addBlock(page, 'Файл', 'Добавить блок'));
    const file = block(page, '5. Файл');
    await editInItsOwnSaveWindow(control, () =>
      file.getByRole('textbox', { name: 'Вопрос', exact: true }).fill('Пришлите фото упражнения 3.'),
    );
    await editInItsOwnSaveWindow(control, () => file.getByRole('textbox', { name: 'Баллы', exact: true }).fill('6'));
    await editInItsOwnSaveWindow(control, () => file.getByRole('button', { name: 'Пояснение', exact: true }).click());
    await editInItsOwnSaveWindow(control, () =>
      file.getByRole('textbox', { name: 'Пояснение', exact: true }).fill('Проверьте порядок слов.'),
    );
    await skipSaveDelay(page);

    await expect(page.getByText('Готово к выдаче', { exact: true })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: /^Сохранено$/ })).toBeVisible();
    const templateId = new URL(page.url()).pathname.split('/').at(-1) ?? '';
    const studentView = page.waitForResponse(
      (response) => new URL(response.url()).pathname === `/api/v1/library/templates/${templateId}/student-view`,
    );
    await page.getByRole('button', { name: 'Предпросмотр', exact: true }).click();
    const responseText = await (await studentView).text();
    const preview = dialog(page);
    await expect(preview.getByRole('button', { name: 'Закрыть', exact: true })).toBeFocused();
    await expect(preview.locator('ol > li')).toHaveCount(5);
    await expect(preview.locator('ol > li').nth(1).getByRole('link', { name: 'Irregular verbs' })).toBeVisible();
    await expect(preview.locator('ol > li').nth(2).getByRole('radio')).toHaveCount(2);
    const previewText = await preview.innerText();
    for (const explanation of ['Неправильный глагол', 'не образуется по правилу', 'Проверьте порядок слов']) {
      expect(previewText).not.toContain(explanation);
      expect(responseText).not.toContain(explanation);
    }
    for (const key of ['"correct"', '"accepted_answers"', '"explanation"', '"points"', '"max_points"']) {
      expect(responseText).not.toContain(key);
    }
    expect(previewText).not.toMatch(/балл/i);
    await preview.getByRole('button', { name: 'Закрыть', exact: true }).click();

    await page.getByRole('navigation', { name: 'Путь к папке' }).getByRole('link', { name: 'Библиотека' }).click();
    const row = page
      .getByRole('table', { name: 'Содержимое библиотеки' })
      .locator('tr', { hasText: 'Past simple, week 1' });
    await expect(row).toContainText('Готово');
    await expect(row).toContainText('3 вопроса');
    await expect(row).toContainText('10 баллов');
  });
});

async function holdTheFolderRefetch(page: Page): Promise<() => Promise<boolean>> {
  const folders = /\/api\/v1\/library\/folders$/;
  let release = (): void => {
    throw new Error('folder release is not initialized');
  };
  let complete = (): void => {
    throw new Error('folder completion is not initialized');
  };
  let fail: (error: unknown) => void = (): void => {
    throw new Error('folder failure is not initialized');
  };
  const resumed = new Promise<void>((resolve) => {
    release = resolve;
  });
  const completed = new Promise<void>((resolve, reject) => {
    complete = resolve;
    fail = reject;
  });
  let held: Request | null = null;
  let aborted = false;
  const finished = (request: Request): void => {
    if (request === held) complete();
  };
  const failed = (request: Request): void => {
    if (request === held) {
      aborted = true;
      complete();
    }
  };
  page.on('requestfinished', finished);
  page.on('requestfailed', failed);
  await page.route(folders, async (route) => {
    held ??= route.request();
    await resumed;
    try {
      await route.continue();
    } catch (error) {
      fail(error);
      throw error;
    }
  });
  return async (): Promise<boolean> => {
    release();
    await completed;
    page.off('requestfinished', finished);
    page.off('requestfailed', failed);
    await page.unroute(folders);
    return aborted;
  };
}
