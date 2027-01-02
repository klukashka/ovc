import { randomUUID } from 'node:crypto';
import { open } from 'node:fs/promises';

import type { Locator, Page } from '@playwright/test';

import {
  type TestAccount,
  newTestAccount,
  pageLoaded,
  registerTutor,
  signInThroughTheApi,
  testNetAddress,
} from './accounts.ts';
import type { Deployment } from './deployment.ts';
import {
  chooseFromPageMenu,
  diagnosedTest as test,
  expect,
  openPageMenu,
  pageMenuButton,
  seedVerifiedUser,
} from './fixtures.ts';
import { type OwnTaskPlace, createOwnTask, seedOwnTaskPlace } from './bank.ts';
import { createReadyTemplate } from './homework.ts';
import {
  accountId,
  closeSockets,
  expectLinuxWebKitToRefuseServiceRestart,
  expectRefetchedAfterTheSocketIsReady,
  trafficAfterReady,
} from './realtime.ts';
import { visibleLabelLines } from './textLines.ts';
import { accessToken, callApi, inSeedBatches, seedActiveStudent } from './tutoring.ts';
import { addDays, localDate, scheduleLessonsWithIds } from './schedule.ts';

const unknownFolderId = '00000000-0000-4000-8000-00000000f01d';
const documentBytes = Buffer.from(
  '%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
);
const markup = '<img src=x onerror="document.title=1"><b>Bold</b>';
const pageMenu = 'More library actions';
const createMenu = 'Create';
const libraryQueryPaths: readonly string[] = ['/api/v1/library', '/api/v1/library/folders'];

interface UploadFile {
  readonly name: string;
  readonly mimeType: string;
  readonly buffer: Buffer;
}

const chapterFile: UploadFile = { name: 'Chapter one.pdf', mimeType: 'application/pdf', buffer: documentBytes };

function identifierOf(body: unknown): string {
  if (typeof body !== 'object' || body === null || !('id' in body) || typeof body.id !== 'string') {
    throw new Error('the answer has no identifier');
  }
  return body.id;
}

async function createFolder(
  deployment: Deployment,
  tutor: TestAccount,
  name: string,
  parentId: string | null = null,
): Promise<string> {
  const answer = await callApi(deployment, await accessToken(deployment, tutor), 'POST', '/library/folders', {
    name,
    parent_id: parentId,
  });
  if (answer.status !== 201) {
    throw new Error(`creating a folder answered ${String(answer.status)}`);
  }
  return identifierOf(answer.body);
}

async function deleteFolderThroughTheApi(deployment: Deployment, tutor: TestAccount, id: string): Promise<void> {
  const answer = await callApi(deployment, await accessToken(deployment, tutor), 'DELETE', `/library/folders/${id}`);
  if (answer.status !== 204) {
    throw new Error(`deleting a folder answered ${String(answer.status)}`);
  }
}

async function createTemplate(
  deployment: Deployment,
  tutor: TestAccount,
  title: string,
  folderId: string | null = null,
): Promise<string> {
  const answer = await callApi(deployment, await accessToken(deployment, tutor), 'POST', '/library/templates', {
    title,
    folder_id: folderId,
    blocks: [],
  });
  if (answer.status !== 201) {
    throw new Error(`creating a template answered ${String(answer.status)}`);
  }
  return identifierOf(answer.body);
}

async function renameTemplate(deployment: Deployment, tutor: TestAccount, id: string, title: string): Promise<void> {
  const token = await accessToken(deployment, tutor);
  const read = await callApi(deployment, token, 'GET', `/library/templates/${id}`);
  const body = read.body;
  if (read.status !== 200 || typeof body !== 'object' || body === null || !('version' in body)) {
    throw new Error(`reading a template answered ${String(read.status)}`);
  }
  const saved = await callApi(deployment, token, 'PUT', `/library/templates/${id}`, {
    title,
    blocks: [],
    version: body.version,
    save_id: randomUUID(),
  });
  if (saved.status !== 200) {
    throw new Error(`saving a template answered ${String(saved.status)}`);
  }
}

async function deleteTemplate(deployment: Deployment, tutor: TestAccount, id: string): Promise<void> {
  const answer = await callApi(deployment, await accessToken(deployment, tutor), 'DELETE', `/library/templates/${id}`);
  if (answer.status !== 204) {
    throw new Error(`deleting a template answered ${String(answer.status)}`);
  }
}

async function createMaterial(
  deployment: Deployment,
  tutor: TestAccount,
  title: string,
  folderId: string | null,
): Promise<string> {
  const token = await accessToken(deployment, tutor);
  const body = new FormData();
  body.append('file', new Blob([new Uint8Array(chapterFile.buffer)], { type: chapterFile.mimeType }), chapterFile.name);
  const uploaded = await fetch(`${deployment.apiUrl}/api/v1/uploads?context=library`, {
    signal: AbortSignal.timeout(10_000),
    method: 'POST',
    headers: { Origin: deployment.origin, 'X-Forwarded-For': testNetAddress(), Authorization: `Bearer ${token}` },
    body,
  });
  if (uploaded.status !== 201) {
    throw new Error(`uploading a material answered ${String(uploaded.status)}`);
  }
  const attachmentId = identifierOf(await uploaded.json());
  const answer = await callApi(deployment, token, 'POST', '/library/materials', {
    attachment_id: attachmentId,
    title,
    folder_id: folderId,
  });
  if (answer.status !== 201) {
    throw new Error(`creating a material answered ${String(answer.status)}`);
  }
  return identifierOf(answer.body);
}

async function openLibrary(page: Page, tutor: TestAccount, address = '/homework/library'): Promise<void> {
  await signInThroughTheApi(page, tutor);
  const traffic = trafficAfterReady(page, libraryQueryPaths);
  await traffic.initialize();
  await page.goto(address);
  await page.getByRole('heading', { level: 1, name: 'Library' }).waitFor();
  await expectRefetchedAfterTheSocketIsReady(traffic);
}

function items(page: Page): Locator {
  return page.getByRole('table', { name: 'Library items', exact: true });
}

function libraryRow(page: Page, title: string): Locator {
  return items(page).getByRole('row').filter({ hasText: title });
}

function dialog(page: Page): Locator {
  return page.getByRole('dialog');
}

function heading(page: Page): Locator {
  return page.getByRole('heading', { level: 1, name: 'Library' });
}

function menuButton(page: Page): Locator {
  return page.locator('main header').getByRole('button', { name: pageMenu, exact: true });
}

async function chooseRowAction(page: Page, title: string, action: string): Promise<void> {
  await page.getByRole('button', { name: `Actions for ${title}`, exact: true }).click();
  await page.locator('main [aria-expanded="true"] + div').getByRole('button', { name: action, exact: true }).click();
}

const transparent = 'rgba(0, 0, 0, 0)';

async function backgroundOf(locator: Locator): Promise<string> {
  return locator.evaluate((element) => getComputedStyle(element).backgroundColor);
}

async function submitNewFolder(page: Page, name: string): Promise<void> {
  await chooseFromPageMenu(page, pageMenu, 'New folder');
  await dialog(page).getByRole('textbox', { name: 'Folder name' }).fill(name);
  await dialog(page).getByRole('button', { name: 'Create', exact: true }).click();
}

async function uploadThroughTheMenu(page: Page, file: UploadFile): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await chooseFromPageMenu(page, pageMenu, 'Upload material');
  await (await chooser).setFiles(file);
}

test.use({ locale: 'en-GB', viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });

test('the library loads its whiteboards on All and opens the dedicated tab', async ({ page, deployment }) => {
  const tutor = await seedVerifiedUser(deployment, 'Whiteboard Tutor', 'en');
  const whiteboardsPath = '/api/v1/library/whiteboards';
  const response = page.waitForResponse((reply) => new URL(reply.url()).pathname === whiteboardsPath);
  await openLibrary(page, tutor);
  expect((await response).ok()).toBe(true);

  const navigation = page.getByRole('navigation', { name: 'Library sections' });
  const tab = navigation.getByRole('link', { name: 'Whiteboards' });
  await expect(tab).toBeVisible();
  await tab.click();
  const empty = page.getByText('Save a whiteboard during a video lesson and it will appear here.');
  await expect(empty).toBeVisible();

  await navigation.getByRole('link', { name: 'Files' }).click();
  await expect(empty).toBeHidden();
  await expect(navigation.getByRole('link', { name: 'Files' })).toHaveAttribute('aria-current', 'page');
  await pageLoaded(page);
});

test('library search keeps its starting folder when switching types', async ({ page, deployment }) => {
  const tutor = await seedVerifiedUser(deployment, 'Library Search Tutor', 'en');
  const folderId = await createFolder(deployment, tutor, 'Practice');
  await createTemplate(deployment, tutor, 'Ёлка — задания', folderId);
  await openLibrary(page, tutor);
  await items(page).getByRole('link', { name: 'Practice', exact: true }).click();

  const search = page.getByRole('searchbox', { name: 'Search the library' });
  await search.fill('елка -');
  await page.waitForURL((url) => url.searchParams.get('q') === 'елка -' && url.searchParams.get('folder') === folderId);

  const navigation = page.getByRole('navigation', { name: 'Library sections' });
  await navigation.getByRole('link', { name: 'Whiteboards' }).click();
  await page.waitForURL((url) => url.searchParams.get('view') === 'boards');
  await navigation.getByRole('link', { name: 'Homework templates' }).click();
  await page.waitForURL((url) => url.searchParams.get('view') === 'templates');

  await page.getByRole('button', { name: 'Clear the search', exact: true }).click();

  await expect(page.getByRole('navigation', { name: 'Folder path' }).getByText('Practice')).toBeVisible();
  await expect(items(page).getByRole('link', { name: 'Ёлка — задания', exact: true })).toBeVisible();
});

test.describe('library folders', () => {
  test('New folder opens on its name field', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await openLibrary(page, tutor);
    await page.getByRole('heading', { name: 'Build your first assignment' }).waitFor();

    await chooseFromPageMenu(page, pageMenu, 'New folder');

    await expect(dialog(page).getByRole('textbox', { name: 'Folder name' })).toBeFocused();
  });

  test('saving a new folder focuses the new row, showing markup as text', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await openLibrary(page, tutor);
    await page.getByRole('heading', { name: 'Build your first assignment' }).waitFor();

    await submitNewFolder(page, markup);

    await expect(items(page).getByRole('link', { name: markup, exact: true })).toBeFocused();
    await expect(page.locator('main img')).toHaveCount(0);
  });

  test('a taken name shows under the name field and keeps focus there', async ({ page, deployment, diagnostics }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createFolder(deployment, tutor, 'Grammar');
    await openLibrary(page, tutor);
    diagnostics.expectFailure({ method: 'POST', path: '/api/v1/library/folders', status: 422 });

    await submitNewFolder(page, 'GRAMMAR');

    await expect(dialog(page).getByText('A folder with this name already exists here.')).toBeVisible();
    await expect(dialog(page).getByRole('textbox', { name: 'Folder name' })).toBeFocused();
  });

  test('the depth limit shows under the name field inside a third-level folder with its path', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const first = await createFolder(deployment, tutor, 'Grammar');
    const second = await createFolder(deployment, tutor, 'Verbs', first);
    const third = await createFolder(deployment, tutor, 'Irregular', second);
    await openLibrary(page, tutor, `/homework/library?folder=${third}`);
    diagnostics.expectFailure({ method: 'POST', path: '/api/v1/library/folders', status: 422 });

    await submitNewFolder(page, 'Too deep');

    await expect(dialog(page).getByText('Folders can be nested at most three levels deep.')).toBeVisible();
    await expect(dialog(page).getByRole('textbox', { name: 'Folder name' })).toBeFocused();
    await expect(page.getByRole('navigation', { name: 'Folder path' })).toHaveText(
      'All folders›Grammar›Verbs›Irregular',
    );
  });

  test('Rename opens on the current name', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createFolder(deployment, tutor, 'Grammer');
    await openLibrary(page, tutor);

    await chooseRowAction(page, 'Grammer', 'Rename');

    await expect(dialog(page).getByRole('textbox', { name: 'Folder name' })).toBeFocused();
    await expect(dialog(page).getByRole('textbox', { name: 'Folder name' })).toHaveValue('Grammer');
  });

  test('saving a renamed folder focuses its row', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createFolder(deployment, tutor, 'Grammer');
    await openLibrary(page, tutor);
    await chooseRowAction(page, 'Grammer', 'Rename');

    await dialog(page).getByRole('textbox', { name: 'Folder name' }).fill('Grammar');
    await dialog(page).getByRole('button', { name: 'Save', exact: true }).click();

    await expect(items(page).getByRole('link', { name: 'Grammar', exact: true })).toBeFocused();
  });

  test('Move opens on the destination', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createFolder(deployment, tutor, 'Grammar');
    await createFolder(deployment, tutor, 'Vocabulary');
    await openLibrary(page, tutor);

    await chooseRowAction(page, 'Vocabulary', 'Move');

    await expect(dialog(page).getByRole('combobox', { name: 'Destination' })).toBeFocused();
  });

  test('moving names the item and its folder and moves focus to Undo', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createFolder(deployment, tutor, 'Grammar');
    await createFolder(deployment, tutor, 'Vocabulary');
    await openLibrary(page, tutor);

    await chooseRowAction(page, 'Vocabulary', 'Move');
    await dialog(page).getByRole('combobox', { name: 'Destination' }).selectOption({ label: 'Grammar' });
    await dialog(page).getByRole('button', { name: 'Move', exact: true }).click();

    await expect(page.getByRole('status').filter({ hasText: 'Moved: Vocabulary to Grammar' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeFocused();
    await expect(items(page).getByRole('link')).toHaveText(['Grammar']);
  });

  test('the Undo notice of a move is gone after opening another folder and coming back', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createFolder(deployment, tutor, 'Grammar');
    await createFolder(deployment, tutor, 'Vocabulary');
    await openLibrary(page, tutor);
    await chooseRowAction(page, 'Vocabulary', 'Move');
    await dialog(page).getByRole('combobox', { name: 'Destination' }).selectOption({ label: 'Grammar' });
    await dialog(page).getByRole('button', { name: 'Move', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeFocused();

    await items(page).getByRole('link', { name: 'Grammar' }).click();
    await expect(items(page).getByRole('link')).toHaveText(['Vocabulary']);
    await page.goBack();

    await expect(items(page).getByRole('link')).toHaveText(['Grammar']);
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);
  });

  test('Delete is the last item of the row menu after a separator, styled as dangerous', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createFolder(deployment, tutor, 'Grammar');
    await openLibrary(page, tutor);

    await page.getByRole('button', { name: 'Actions for Grammar', exact: true }).click();

    const lastItem = page.locator('main [aria-expanded="true"] + div').locator(':scope > button:last-child');
    await expect(lastItem).toHaveText('Delete');
    await expect(lastItem).toHaveClass(/text-danger/);
    await expect(lastItem.locator('svg')).toHaveCount(1);
    await expect(page.locator('main [aria-expanded="true"] + div').locator(':scope > hr')).toHaveCount(1);
  });

  test('deleting a folder asks first, opens on Cancel and shows its filled consequence first and a quiet Cancel after it', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createFolder(deployment, tutor, 'Grammar');
    await openLibrary(page, tutor);

    await chooseRowAction(page, 'Grammar', 'Delete');

    await expect(dialog(page).getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
    await expect(page.getByRole('dialog', { name: 'Delete the folder Grammar?' })).toContainText(
      'The empty folder is deleted. Nobody is notified. It cannot be undone.',
    );
    await expect(dialog(page).getByRole('button')).toHaveText(['Delete folder', 'Cancel']);
    expect(await backgroundOf(dialog(page).getByRole('button', { name: 'Delete folder', exact: true }))).not.toBe(
      transparent,
    );
    expect(await backgroundOf(dialog(page).getByRole('button', { name: 'Cancel', exact: true }))).toBe(transparent);
  });

  test('deleting a folder that is not empty shows the refusal in the dialog', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const grammar = await createFolder(deployment, tutor, 'Grammar');
    await createFolder(deployment, tutor, 'Verbs', grammar);
    await openLibrary(page, tutor);
    diagnostics.expectFailure({ method: 'DELETE', path: `/api/v1/library/folders/${grammar}`, status: 409 });

    await chooseRowAction(page, 'Grammar', 'Delete');
    await dialog(page).getByRole('button', { name: 'Delete folder', exact: true }).click();

    await expect(dialog(page).getByText('Only an empty folder can be deleted.')).toBeFocused();
  });

  test('deleting a folder moves focus to the row that took its place', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createFolder(deployment, tutor, 'Alpha');
    await createFolder(deployment, tutor, 'Beta');
    await openLibrary(page, tutor);

    await chooseRowAction(page, 'Alpha', 'Delete');
    await dialog(page).getByRole('button', { name: 'Delete folder', exact: true }).click();

    await expect(items(page).getByRole('link', { name: 'Beta', exact: true })).toBeFocused();
    await expect(items(page).getByRole('link')).toHaveText(['Beta']);
  });

  test('a folder that a refetch removes while its delete dialog is open hands focus to the row that took its place when the dialog closes', async ({
    page,
    deployment,
    diagnostics,
    browserName,
  }) => {
    expectLinuxWebKitToRefuseServiceRestart(diagnostics, browserName, deployment.origin);
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const alpha = await createFolder(deployment, tutor, 'Alpha');
    await createFolder(deployment, tutor, 'Beta');
    await openLibrary(page, tutor);
    await chooseRowAction(page, 'Alpha', 'Delete');
    await deleteFolderThroughTheApi(deployment, tutor, alpha);
    await closeSockets(deployment, await accountId(deployment, tutor), 1012);
    await items(page).getByRole('link', { name: 'Alpha', exact: true }).waitFor({ state: 'detached' });

    await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click();

    await expect(items(page).getByRole('link', { name: 'Beta', exact: true })).toBeFocused();
  });

  test('opening a folder from its row moves focus to the page heading', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const grammar = await createFolder(deployment, tutor, 'Grammar');
    await createFolder(deployment, tutor, 'Verbs', grammar);
    await openLibrary(page, tutor);
    await items(page).getByRole('link', { name: 'Grammar', exact: true }).focus();

    await page.keyboard.press('Enter');

    await expect(items(page).getByRole('link', { name: 'Verbs', exact: true })).toBeVisible();
    await expect(heading(page)).toBeFocused();
  });

  test('choosing a folder from the breadcrumbs moves focus to the page heading', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const grammar = await createFolder(deployment, tutor, 'Grammar');
    const verbs = await createFolder(deployment, tutor, 'Verbs', grammar);
    await openLibrary(page, tutor, `/homework/library?folder=${verbs}`);
    await page
      .getByRole('navigation', { name: 'Folder path' })
      .getByRole('link', { name: 'Grammar', exact: true })
      .focus();

    await page.keyboard.press('Enter');

    await expect(items(page).getByRole('link', { name: 'Verbs', exact: true })).toBeVisible();
    await expect(heading(page)).toBeFocused();
  });

  test('opening a folder from its row names it as the current folder in the path and moves focus to the page heading', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createFolder(deployment, tutor, 'Grammar');
    await createFolder(deployment, tutor, 'Reading');
    await openLibrary(page, tutor);
    await items(page).getByRole('link', { name: 'Reading', exact: true }).focus();

    await page.keyboard.press('Enter');

    await expect(page.getByText('This folder is empty')).toBeVisible();
    const path = page.getByRole('navigation', { name: 'Folder path' });
    await expect(path.locator('[aria-current="page"]')).toHaveText('Reading');
    await expect(path.getByRole('link', { name: 'Reading', exact: true })).toHaveCount(0);
    await expect(heading(page)).toBeFocused();
  });

  test('the folder path names the open folder after All folders', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const grammar = await createFolder(deployment, tutor, 'Grammar');
    await createFolder(deployment, tutor, 'Verbs', grammar);
    await openLibrary(page, tutor, `/homework/library?folder=${grammar}`);

    await chooseRowAction(page, 'Verbs', 'Move');

    const path = page.getByRole('navigation', { name: 'Folder path' });
    await expect(path.getByRole('link').first()).toHaveText('All folders');
    await expect(path.locator('[aria-current="page"]')).toHaveText('Grammar');
    await expect(path.getByRole('link', { name: 'Library', exact: true })).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Folders' })).toHaveCount(0);
    await expect(dialog(page).getByRole('combobox', { name: 'Destination' }).locator('option').first()).toHaveText(
      'Library',
    );
  });

  test('an unknown folder shows Not found', async ({ page, deployment, diagnostics }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await signInThroughTheApi(page, tutor);
    diagnostics.expectFailure({ method: 'GET', path: `/api/v1/library?folder=${unknownFolderId}`, status: 404 });

    await page.goto(`/homework/library?folder=${unknownFolderId}`);

    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeFocused();
  });
});

test.describe('library materials', () => {
  test('an upload opens on its title from the file name', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await openLibrary(page, tutor);

    await uploadThroughTheMenu(page, chapterFile);

    await expect(dialog(page).getByRole('textbox', { name: 'Title' })).toBeFocused();
    await expect(dialog(page).getByRole('textbox', { name: 'Title' })).toHaveValue('Chapter one');
    await expect(dialog(page).getByText('Uploaded: Chapter one.pdf')).toBeVisible();
  });

  test('saving an upload focuses the material row', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await openLibrary(page, tutor);
    await uploadThroughTheMenu(page, chapterFile);
    await dialog(page).getByText('Uploaded: Chapter one.pdf').waitFor();

    await dialog(page).getByRole('button', { name: 'Save', exact: true }).click();

    await expect(items(page).getByRole('button', { name: 'Chapter one', exact: true })).toBeFocused();
    await expect(items(page).locator('tbody tr')).toContainText(['Chapter one.pdf']);
  });

  test('a material card opens its details and renaming focuses its row', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createMaterial(deployment, tutor, 'Chapter one', null);
    await openLibrary(page, tutor);

    await items(page).getByRole('button', { name: 'Chapter one', exact: true }).click();
    await expect(dialog(page).getByRole('heading', { name: 'Chapter one', exact: true })).toBeVisible();
    const downloading = page.waitForEvent('download');
    await dialog(page).getByRole('button', { name: 'Download', exact: true }).click();
    const download = await downloading;
    const close = dialog(page).getByRole('button', { name: 'Close', exact: true });
    await expect(close).toBeEnabled();
    await close.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await chooseRowAction(page, 'Chapter one', 'Rename');
    await dialog(page).getByRole('textbox', { name: 'Title' }).fill('Chapter 1');
    await dialog(page).getByRole('button', { name: 'Save', exact: true }).click();

    expect(download.suggestedFilename()).toBe('Chapter one.pdf');
    await expect(items(page).getByRole('button', { name: 'Chapter 1', exact: true })).toBeFocused();
  });

  test('a material attaches to a scheduled lesson and returns focus to its card', async ({
    page,
    deployment,
    control,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const student = await seedActiveStudent(deployment, tutor, 'Anna');
    const [lesson] = await scheduleLessonsWithIds(deployment, tutor, {
      relationship_id: student.cardId,
      title: 'Algebra',
      date: addDays(localDate(await control.now(), 'Europe/Moscow'), 1),
      start: '18:00',
      duration_minutes: 60,
    });
    if (lesson === undefined) throw new Error('the fixture did not create a lesson');
    const material = await createMaterial(deployment, tutor, 'Chapter one', null);
    await openLibrary(page, tutor);
    const card = items(page).getByRole('button', { name: 'Chapter one', exact: true });
    await card.click();

    await dialog(page).getByRole('button', { name: 'To a lesson', exact: true }).click();
    await expect(dialog(page).getByRole('heading', { name: 'Attach to a lesson' })).toBeFocused();
    await dialog(page).getByLabel('Choose a lesson', { exact: true }).selectOption(lesson.id);
    await dialog(page).getByRole('button', { name: 'Attach', exact: true }).click();

    await expect(dialog(page).getByText('The material is attached to the lesson.', { exact: true })).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Close', exact: true }).click();
    await expect(card).toBeFocused();
    const attached = await callApi(deployment, await accessToken(deployment, tutor), 'GET', `/lessons/${lesson.id}`);
    expect(attached.body).toMatchObject({ materials: [{ material_id: material }] });
  });

  test('search finds materials across folders with their path, skips a blank query and clears back', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const reading = await createFolder(deployment, tutor, 'Reading');
    await createMaterial(deployment, tutor, 'Chapter one', reading);
    await openLibrary(page, tutor);
    const queries: string[] = [];
    page.on('request', (request) => {
      const address = new URL(request.url());
      if (address.pathname === '/api/v1/library' && address.searchParams.has('q')) {
        queries.push(address.searchParams.get('q') ?? '');
      }
    });
    const search = page.getByRole('searchbox', { name: 'Search the library' });
    const results = page.getByRole('table', { name: 'Search results', exact: true });

    await search.fill('   ');
    await search.fill('CHAPTER');
    await results.waitFor();
    const found = await results.locator('tbody tr').allTextContents();
    await search.fill('nothing like this');
    await page.getByText('Nothing found').waitFor();
    await search.fill('');

    expect(found).toHaveLength(1);
    expect(found[0]).toContain('Library / Reading');
    expect(queries).toContain('CHAPTER');
    expect(queries).not.toContain('   ');
    await expect(items(page).getByRole('link')).toHaveText(['Reading']);
  });

  test('the search clear button empties the field, keeps focus in it and then hides', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createFolder(deployment, tutor, 'Reading');
    await createMaterial(deployment, tutor, 'Chapter one', null);
    await openLibrary(page, tutor);
    const search = page.getByRole('searchbox', { name: 'Search the library' });
    await search.fill('chapter');
    await page.getByRole('table', { name: 'Search results', exact: true }).waitFor();

    await page.getByRole('button', { name: 'Clear the search', exact: true }).click();

    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await expect(page.getByRole('button', { name: 'Clear the search', exact: true })).toHaveCount(0);
    await expect(items(page).getByRole('link')).toHaveText(['Reading']);
  });

  test('moving a material announces Moved. with focus and the material appears in its folder', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const reading = await createFolder(deployment, tutor, 'Reading');
    await createMaterial(deployment, tutor, 'Chapter one', null);
    await openLibrary(page, tutor);

    await chooseRowAction(page, 'Chapter one', 'Move');
    await dialog(page).getByRole('combobox', { name: 'Destination' }).selectOption({ label: 'Reading' });
    await dialog(page).getByRole('button', { name: 'Move', exact: true }).click();

    await expect(page.getByRole('status').filter({ hasText: 'Moved: Chapter one to Reading' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeFocused();
    await expect(items(page).locator('tbody tr')).toHaveCount(1);
    await page.goto(`/homework/library?folder=${reading}`);
    await expect(items(page).getByRole('button', { name: 'Chapter one', exact: true })).toBeVisible();
  });

  test('a folder created while searching returns focus to More library actions', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createMaterial(deployment, tutor, 'Chapter one', null);
    await openLibrary(page, tutor);
    await page.getByRole('searchbox', { name: 'Search the library' }).fill('chapter');
    await page.getByRole('table', { name: 'Search results', exact: true }).waitFor();

    await submitNewFolder(page, 'Archive');

    await expect(dialog(page)).toHaveCount(0);
    await expect(menuButton(page)).toBeFocused();
  });

  test('deleting the last material of a folder focuses the page heading and shows the empty folder', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const reading = await createFolder(deployment, tutor, 'Reading');
    await createMaterial(deployment, tutor, 'Chapter one', reading);
    await openLibrary(page, tutor, `/homework/library?folder=${reading}`);

    await chooseRowAction(page, 'Chapter one', 'Delete');
    const question = await dialog(page).textContent();
    await dialog(page).getByRole('button', { name: 'Delete material', exact: true }).click();

    expect(question).toContain('Delete the material Chapter one?');
    expect(question).toContain(
      'Lessons and assignments that use it keep the file. Nobody is notified. It cannot be undone.',
    );
    await expect(page.getByText('This folder is empty')).toBeVisible();
    await expect(heading(page)).toBeFocused();
  });
});

test.describe('library templates', () => {
  test('a ready template shows Issue and an incomplete template opens from its title', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createFolder(deployment, tutor, 'Grammar');
    await createMaterial(deployment, tutor, 'Chapter one', null);
    await createReadyTemplate(deployment, tutor, 'Fractions');
    await createTemplate(deployment, tutor, 'Essay');

    await openLibrary(page, tutor);

    await expect(libraryRow(page, 'Fractions').getByRole('button')).toHaveCount(2);
    await expect(libraryRow(page, 'Fractions').getByRole('button').first()).toHaveAccessibleName('Issue Fractions');
    await expect(libraryRow(page, 'Essay').getByRole('button')).toHaveCount(1);
    await expect(libraryRow(page, 'Essay').getByRole('link', { name: 'Essay', exact: true })).toBeVisible();
    await expect(libraryRow(page, 'Grammar').getByRole('button')).toHaveCount(1);
    await expect(libraryRow(page, 'Chapter one').getByRole('button')).toHaveCount(2);
    await expect(libraryRow(page, 'Chapter one').getByRole('button').first()).toHaveAccessibleName('Chapter one');
  });

  test('at 800 px Issue stays on one line and the title still opens the template', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createReadyTemplate(deployment, tutor, 'Fractions with a rather long title for a narrow table');
    await createTemplate(deployment, tutor, 'Essay with a rather long title for a narrow table');
    await page.setViewportSize({ width: 800, height: 1000 });

    await openLibrary(page, tutor);

    const issue = items(page).getByRole('button', {
      name: 'Issue Fractions with a rather long title for a narrow table',
      exact: true,
    });
    const open = items(page).getByRole('link', {
      name: 'Essay with a rather long title for a narrow table',
      exact: true,
    });
    await expect(issue).toBeVisible();
    await expect(open).toBeVisible();
    expect(await visibleLabelLines(issue)).toBe(1);
    await open.click();
    await expect(
      page.getByRole('heading', { name: 'Essay with a rather long title for a narrow table', level: 1 }),
    ).toBeVisible();
  });

  test('the row’s Issue opens the Issue page with the template and Back returns focus to it', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const template = await createReadyTemplate(deployment, tutor, 'Fractions');
    await openLibrary(page, tutor);
    const issue = items(page).getByRole('button', { name: 'Issue Fractions', exact: true });

    await issue.click();
    await page.getByRole('heading', { level: 1, name: 'Issue assignment' }).waitFor();
    const issueAddress = new URL(page.url());
    await page.goBack();

    expect(`${issueAddress.pathname}${issueAddress.search}`).toBe(`/homework/issue?template=${template.id}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Issue assignment' })).toBeHidden();
    await expect(issue).toBeFocused();
  });

  test('a template row shows its readiness and Duplicate focuses the copy', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createTemplate(deployment, tutor, 'Essay');
    await openLibrary(page, tutor);
    const row = await items(page).locator('tbody tr').first().textContent();

    await chooseRowAction(page, 'Essay', 'Duplicate');

    expect(row).toContain('Incomplete');
    expect(row).toContain('0 questions');
    await expect(items(page).getByRole('link', { name: 'Essay (copy)', exact: true })).toBeFocused();
  });

  test('a template deleted elsewhere shows the gone notice with focus and leaves the list', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createTemplate(deployment, tutor, 'Essay');
    const gone = await createTemplate(deployment, tutor, 'Quiz');
    await openLibrary(page, tutor);
    await items(page).getByRole('link', { name: 'Quiz', exact: true }).waitFor();
    await deleteTemplate(deployment, tutor, gone);
    diagnostics.expectFailure({ method: 'POST', path: `/api/v1/library/templates/${gone}/duplicate`, status: 404 });

    await chooseRowAction(page, 'Quiz', 'Duplicate');

    await expect(page.getByText('This item is no longer in your library.')).toBeFocused();
    await expect(items(page).getByRole('link')).toHaveText(['Essay']);
  });

  test('Undo after moving a template puts it back and moves focus to the result', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createFolder(deployment, tutor, 'Unit 1');
    await createTemplate(deployment, tutor, 'Essay');
    await openLibrary(page, tutor);
    await chooseRowAction(page, 'Essay', 'Move');
    await dialog(page).getByRole('combobox', { name: 'Destination' }).selectOption({ label: 'Unit 1' });
    await dialog(page).getByRole('button', { name: 'Move', exact: true }).click();
    const undo = page.getByRole('button', { name: 'Undo', exact: true });
    await expect(undo).toBeFocused();
    await expect(items(page).getByRole('link')).toHaveText(['Unit 1']);

    await undo.click();

    await expect(page.getByRole('status').filter({ hasText: 'Moved back: Essay' })).toBeFocused();
    await expect(items(page).getByRole('link')).toHaveText(['Unit 1', 'Essay']);
  });

  test('Undo of a template move after the template changed says so and leaves it in place', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createFolder(deployment, tutor, 'Unit 1');
    const essay = await createTemplate(deployment, tutor, 'Essay');
    diagnostics.expectFailure({ method: 'PATCH', path: `/api/v1/library/templates/${essay}`, status: 409 });
    await openLibrary(page, tutor);
    await chooseRowAction(page, 'Essay', 'Move');
    await dialog(page).getByRole('combobox', { name: 'Destination' }).selectOption({ label: 'Unit 1' });
    await dialog(page).getByRole('button', { name: 'Move', exact: true }).click();
    const undo = page.getByRole('button', { name: 'Undo', exact: true });
    await expect(undo).toBeFocused();
    await renameTemplate(deployment, tutor, essay, 'Essay, revised');

    await undo.press('Enter');

    await expect(
      page.getByRole('alert').filter({ hasText: 'Can’t undo: the item changed since the move.' }),
    ).toBeVisible();
    await expect(undo).toBeFocused();
    await expect(items(page).getByRole('link')).toHaveText(['Unit 1']);
  });

  test('Show more focuses the first new row', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const unit = await createFolder(deployment, tutor, 'Unit 1');
    await inSeedBatches(31, (index) =>
      createTemplate(deployment, tutor, `Quiz ${String(index + 1).padStart(2, '0')}`, unit),
    );
    await openLibrary(page, tutor, `/homework/library?folder=${unit}`);
    await items(page).locator('tbody tr').nth(29).waitFor();

    await page.getByRole('button', { name: 'Show more', exact: true }).click();

    await expect(items(page).locator('tbody tr')).toHaveCount(31);
    await expect(items(page).getByRole('link', { name: 'Quiz 31', exact: true })).toBeFocused();
  });

  test('deleting the last row focuses the row before it', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createTemplate(deployment, tutor, 'Essay');
    await createTemplate(deployment, tutor, 'Quiz');
    await openLibrary(page, tutor);

    await chooseRowAction(page, 'Quiz', 'Delete');
    const question = await dialog(page).textContent();
    await dialog(page).getByRole('button', { name: 'Delete assignment', exact: true }).click();

    expect(question).toContain('Delete the assignment Quiz?');
    expect(question).toContain('Files used only in it are deleted too. Nobody is notified. It cannot be undone.');
    await expect(items(page).getByRole('link', { name: 'Essay', exact: true })).toBeFocused();
    await expect(items(page).getByRole('link')).toHaveText(['Essay']);
  });

  test('Blank template in More library actions opens the builder with its heading focused', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createTemplate(deployment, tutor, 'Essay');
    await openLibrary(page, tutor);

    await chooseFromPageMenu(page, pageMenu, 'Blank template');

    await expect(page).toHaveURL(/\/homework\/templates\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'New assignment' })).toBeFocused();
  });

  test('the More library actions button is busy and unavailable while a blank template is being created', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createTemplate(deployment, tutor, 'Essay');
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let heldCreation: () => void = () => undefined;
    const creationHeld = new Promise<void>((resolve) => {
      heldCreation = resolve;
    });
    await page.route('**/api/v1/library/templates', async (route) => {
      if (route.request().method() === 'POST') {
        heldCreation();
        await released;
      }
      await route.continue();
    });
    await openLibrary(page, tutor);

    await chooseFromPageMenu(page, pageMenu, 'Blank template');
    await creationHeld;

    await expect(menuButton(page)).toHaveAttribute('aria-busy', 'true');
    await expect(menuButton(page)).toHaveAttribute('aria-disabled', 'true');
    release();
    await page.getByRole('heading', { level: 1, name: 'New assignment' }).waitFor();
  });
});

test.describe('library Create menu', () => {
  test('Create opens a menu of Task with questions and Simple task, each described by its hint', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await openLibrary(page, tutor);

    const entries = await openPageMenu(page, createMenu);

    await expect(pageMenuButton(page, createMenu)).toHaveText(createMenu);
    await expect(pageMenuButton(page, createMenu)).toHaveAttribute('aria-expanded', 'true');
    await expect(entries.getByRole('button')).toHaveCount(2);
    await expect(entries.getByRole('button', { name: 'Task with questions', exact: true })).toHaveAccessibleDescription(
      'Checked automatically and answers you check',
    );
    await expect(entries.getByRole('button', { name: 'Simple task', exact: true })).toHaveAccessibleDescription(
      'Instructions, materials and the student’s answer',
    );
  });

  test('Task with questions opens the new task with no question', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await openLibrary(page, tutor);

    await chooseFromPageMenu(page, createMenu, 'Task with questions');

    await expect(page.getByRole('heading', { level: 1, name: 'New task' })).toBeVisible();
    await expect(page).toHaveURL(/\/homework\/new-task$/);
    await expect(page.getByRole('main').getByText('No questions yet.', { exact: true })).toBeVisible();
  });

  test('Back from a new task opened from Create returns focus to Create', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await openLibrary(page, tutor);
    await chooseFromPageMenu(page, createMenu, 'Task with questions');
    await page.getByRole('heading', { level: 1, name: 'New task' }).waitFor();

    await page.getByRole('main').getByRole('link', { name: 'Back to the library', exact: true }).click();

    await expect(heading(page)).toBeVisible();
    await expect(pageMenuButton(page, createMenu)).toBeFocused();
  });

  test('the empty root shows the upload drop zone and no second Create button', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');

    await openLibrary(page, tutor);

    const empty = page
      .getByRole('main')
      .locator('section')
      .filter({
        has: page.getByRole('heading', { level: 2, name: 'Build your first assignment' }),
      });
    await expect(empty).toContainText(
      'Create an assignment with the Create button, or drop a file here to upload it as a material.',
    );
    await expect(empty.getByRole('button')).toHaveText(['Upload material']);
    await expect(empty.locator('[data-drop-zone]')).toBeVisible();
    await expect(page.getByRole('main').getByRole('button', { name: createMenu, exact: true })).toHaveCount(1);
  });
});

test.describe('library uploads', () => {
  test('an unsupported file is refused inside the upload dialog with focus', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await openLibrary(page, tutor);
    diagnostics.expectFailure({ method: 'POST', path: '/api/v1/uploads?context=library', status: 415 });

    await uploadThroughTheMenu(page, { name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });

    await expect(dialog(page).getByRole('alert')).toHaveText('This file type is not supported.');
    await expect(dialog(page).getByRole('alert')).toBeFocused();
  });

  test('a full storage is refused inside the upload dialog with focus, and Cancel returns focus to the menu', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    deployment.administer(['tutors', 'set-quota', tutor.email, '--files', '1', '--recordings', '1']);
    await openLibrary(page, tutor);
    diagnostics.expectFailure({ method: 'POST', path: '/api/v1/uploads?context=library', status: 507 });

    await uploadThroughTheMenu(page, chapterFile);
    await dialog(page).getByRole('alert').waitFor();
    const refusal = await dialog(page).getByRole('alert').textContent();
    await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click();

    expect(refusal).toBe('The file storage is full.');
    await expect(dialog(page)).toHaveCount(0);
    await expect(menuButton(page)).toBeFocused();
  });

  test('a file over 100 MB is refused in the dialog with focus before it is sent', async ({
    page,
    deployment,
  }, testInfo) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const path = testInfo.outputPath('lecture recording.mp4');
    const handle = await open(path, 'w');
    await handle.truncate(100_000_001);
    await handle.close();
    await openLibrary(page, tutor);
    const uploads: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/v1/uploads') {
        uploads.push(request.url());
      }
    });
    const chooser = page.waitForEvent('filechooser');
    await chooseFromPageMenu(page, pageMenu, 'Upload material');

    await (await chooser).setFiles(path);

    await expect(dialog(page).getByRole('alert')).toHaveText('File is larger than 100 MB');
    await expect(dialog(page).getByRole('alert')).toBeFocused();
    expect(uploads).toEqual([]);
  });

  test('a WebP picture over 8 MB is refused in the dialog with focus before it is sent', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await openLibrary(page, tutor);
    const uploads: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/v1/uploads') {
        uploads.push(request.url());
      }
    });

    await uploadThroughTheMenu(page, { name: 'photo.webp', mimeType: 'image/webp', buffer: Buffer.alloc(8_388_609) });

    await expect(dialog(page).getByRole('alert')).toHaveText('WebP pictures can be at most 8 MB');
    await expect(dialog(page).getByRole('alert')).toBeFocused();
    expect(uploads).toEqual([]);
  });

  test('an unconfirmed tutor creates folders and is asked to confirm the email before uploading', async ({
    page,
    deployment,
  }) => {
    const tutor = newTestAccount('Unconfirmed tutor');
    await registerTutor(deployment, tutor, 'en');
    await openLibrary(page, tutor);
    await submitNewFolder(page, 'Drafts');
    await items(page).getByRole('link', { name: 'Drafts', exact: true }).waitFor();

    await chooseFromPageMenu(page, pageMenu, 'Upload material');

    await expect(dialog(page).getByText('Confirm your email to upload files.')).toBeVisible();
    await expect(dialog(page).getByRole('link', { name: 'Confirm email' })).toBeVisible();
    await expect(dialog(page).getByRole('button', { name: 'Close', exact: true })).toBeFocused();
  });
});

test.describe('library checklist step', () => {
  test('a tutor without assignments sees the undone step linking to the library', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await signInThroughTheApi(page, tutor);

    await page.goto('/today');

    const step = page.getByRole('region', { name: 'Getting started' }).locator('[data-step="assignment"]');
    await expect(step).toHaveText(/Create an assignment.*not done/);
    await expect(step.getByRole('link', { name: 'Open the library' })).toHaveAttribute('href', '/homework/library');
  });

  test('a tutor with an assignment sees the step done', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createTemplate(deployment, tutor, 'First quiz');
    await signInThroughTheApi(page, tutor);

    await page.goto('/today');

    const step = page.getByRole('region', { name: 'Getting started' }).locator('[data-step="assignment"]');
    await expect(step).toHaveAttribute('data-done', 'true');
  });
});

const ownTaskPlaces = new WeakMap<Deployment, Promise<OwnTaskPlace>>();

async function ownTaskPlace(deployment: Deployment): Promise<OwnTaskPlace> {
  const known = ownTaskPlaces.get(deployment);
  if (known !== undefined) {
    return known;
  }
  const seeding = seedVerifiedUser(deployment, 'Operator', 'en').then((operator) =>
    seedOwnTaskPlace(deployment, operator),
  );
  ownTaskPlaces.set(deployment, seeding);
  seeding.catch(() => {
    ownTaskPlaces.delete(deployment);
  });
  return seeding;
}

async function deleteOwnTaskThroughTheApi(deployment: Deployment, tutor: TestAccount, id: string): Promise<void> {
  const answer = await callApi(deployment, await accessToken(deployment, tutor), 'DELETE', `/bank/own/tasks/${id}`);
  if (answer.status !== 204) {
    throw new Error(`deleting an own bank task answered ${String(answer.status)}`);
  }
}

test.describe('library bank tasks', () => {
  test('a bank task lists among the folder’s items with its block count and topic and only its menu', async ({
    page,
    deployment,
  }) => {
    const place = await ownTaskPlace(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const unit = await createFolder(deployment, tutor, 'Unit 1');
    await createTemplate(deployment, tutor, 'Essay', unit);
    await createOwnTask(deployment, tutor, 'Find the roots', place, 2, unit);

    await openLibrary(page, tutor, `/homework/library?folder=${unit}`);

    await expect(items(page).getByRole('link')).toHaveText(['Essay', 'Find the roots']);
    const row = libraryRow(page, 'Find the roots');
    await expect(row).toContainText('2 blocks');
    await expect(row).toContainText(place.topic.name);
    await expect(row.getByRole('rowheader')).toContainText('Bank task');
    await expect(row.getByRole('button')).toHaveCount(1);
  });

  test('a bank task’s title opens its editor, whose back button names the task’s folder', async ({
    page,
    deployment,
  }) => {
    const place = await ownTaskPlace(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const unit = await createFolder(deployment, tutor, 'Unit 1');
    const task = await createOwnTask(deployment, tutor, 'Find the roots', place, 1, unit);
    await openLibrary(page, tutor, `/homework/library?folder=${unit}`);

    await items(page).getByRole('link', { name: 'Find the roots', exact: true }).click();

    await expect(page).toHaveURL(new RegExp(`/bank/tasks/${task.id}\\?from=library&folder=${unit}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Find the roots' })).toBeFocused();
    await expect(
      page.getByRole('link', { name: 'Back to the folder “\u2068Unit 1\u2069”', exact: true }),
    ).toBeVisible();
  });

  test('the editor’s back button opened from the library returns to the task’s folder', async ({
    page,
    deployment,
  }) => {
    const place = await ownTaskPlace(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const unit = await createFolder(deployment, tutor, 'Unit 1');
    const task = await createOwnTask(deployment, tutor, 'Find the roots', place, 1, unit);
    await openLibrary(page, tutor, `/homework/library?folder=${unit}`);
    await items(page).getByRole('link', { name: 'Find the roots', exact: true }).click();
    const back = page.getByRole('link', { name: 'Back to the folder “\u2068Unit 1\u2069”', exact: true });
    await back.waitFor();

    await back.click();

    await expect(page).toHaveURL(new RegExp(`/homework/library\\?folder=${unit}$`));
    await expect(items(page).getByRole('link', { name: 'Find the roots', exact: true })).toHaveAttribute(
      'href',
      `/bank/tasks/${task.id}?from=library&folder=${unit}`,
    );
  });

  test('a folder whose bank task moved out of it can be deleted', async ({ page, deployment }) => {
    const place = await ownTaskPlace(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const unit = await createFolder(deployment, tutor, 'Unit 1');
    await createOwnTask(deployment, tutor, 'Find the roots', place, 1, unit);
    await openLibrary(page, tutor, `/homework/library?folder=${unit}`);
    await chooseRowAction(page, 'Find the roots', 'Move');
    await dialog(page).getByRole('combobox', { name: 'Destination' }).selectOption({ label: 'Library' });
    await dialog(page).getByRole('button', { name: 'Move', exact: true }).click();
    await page.getByRole('button', { name: 'Undo', exact: true }).waitFor();
    await page.getByRole('link', { name: 'All folders', exact: true }).click();
    await items(page).getByRole('link', { name: 'Find the roots', exact: true }).waitFor();
    await chooseRowAction(page, 'Unit 1', 'Delete');

    await dialog(page).getByRole('button', { name: 'Delete folder', exact: true }).click();

    await expect(items(page).getByRole('link')).toHaveText(['Find the roots']);
  });

  test('moving a bank task deleted elsewhere shows the gone notice with focus', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const place = await ownTaskPlace(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createFolder(deployment, tutor, 'Unit 1');
    const gone = await createOwnTask(deployment, tutor, 'Find the roots', place, 1);
    await openLibrary(page, tutor);
    await chooseRowAction(page, 'Find the roots', 'Move');
    await dialog(page).getByRole('combobox', { name: 'Destination' }).selectOption({ label: 'Unit 1' });
    await deleteOwnTaskThroughTheApi(deployment, tutor, gone.id);
    diagnostics.expectFailure({ method: 'PATCH', path: `/api/v1/bank/own/tasks/${gone.id}`, status: 404 });

    await dialog(page).getByRole('button', { name: 'Move', exact: true }).click();

    await expect(page.getByText('This item is no longer in your library.')).toBeFocused();
    await expect(items(page).getByRole('link')).toHaveText(['Unit 1']);
  });

  test('Duplicate of a bank task focuses the copy in the same folder', async ({ page, deployment }) => {
    const place = await ownTaskPlace(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createOwnTask(deployment, tutor, 'Find the roots', place, 1);
    await openLibrary(page, tutor);

    await chooseRowAction(page, 'Find the roots', 'Duplicate');

    await expect(items(page).getByRole('link', { name: 'Find the roots (copy)', exact: true })).toBeFocused();
  });

  test('Undo after moving a bank task puts it back and moves focus to the result', async ({ page, deployment }) => {
    const place = await ownTaskPlace(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createFolder(deployment, tutor, 'Unit 1');
    await createOwnTask(deployment, tutor, 'Find the roots', place, 1);
    await openLibrary(page, tutor);
    await chooseRowAction(page, 'Find the roots', 'Move');
    await dialog(page).getByRole('combobox', { name: 'Destination' }).selectOption({ label: 'Unit 1' });
    await dialog(page).getByRole('button', { name: 'Move', exact: true }).click();
    const undo = page.getByRole('button', { name: 'Undo', exact: true });
    await expect(undo).toBeFocused();
    await expect(items(page).getByRole('link')).toHaveText(['Unit 1']);

    await undo.click();

    await expect(page.getByRole('status').filter({ hasText: 'Moved back: Find the roots' })).toBeFocused();
    await expect(items(page).getByRole('link')).toHaveText(['Unit 1', 'Find the roots']);
  });

  test('Delete of a bank task asks first, names the task and opens on Cancel', async ({ page, deployment }) => {
    const place = await ownTaskPlace(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createOwnTask(deployment, tutor, 'Find the roots', place, 1);
    await openLibrary(page, tutor);

    await chooseRowAction(page, 'Find the roots', 'Delete');

    await expect(page.getByRole('dialog', { name: 'Delete the bank task Find the roots?' })).toContainText(
      'The task leaves your bank and your selection.',
    );
    await expect(dialog(page).getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  });

  test('deleting a bank task focuses the row that took its place', async ({ page, deployment }) => {
    const place = await ownTaskPlace(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createTemplate(deployment, tutor, 'Essay');
    await createOwnTask(deployment, tutor, 'Find the roots', place, 1);
    await openLibrary(page, tutor);
    await chooseRowAction(page, 'Find the roots', 'Delete');

    await dialog(page).getByRole('button', { name: 'Delete bank task', exact: true }).click();

    await expect(items(page).getByRole('link', { name: 'Essay', exact: true })).toBeFocused();
    await expect(items(page).getByRole('link')).toHaveText(['Essay']);
  });

  test('a bank task deleted elsewhere shows the gone notice with focus and leaves the list', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const place = await ownTaskPlace(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    await createTemplate(deployment, tutor, 'Essay');
    const gone = await createOwnTask(deployment, tutor, 'Find the roots', place, 1);
    await openLibrary(page, tutor);
    await items(page).getByRole('link', { name: 'Find the roots', exact: true }).waitFor();
    await deleteOwnTaskThroughTheApi(deployment, tutor, gone.id);
    diagnostics.expectFailure({ method: 'POST', path: `/api/v1/bank/own/tasks/${gone.id}/duplicate`, status: 404 });

    await chooseRowAction(page, 'Find the roots', 'Duplicate');

    await expect(page.getByText('This item is no longer in your library.')).toBeFocused();
    await expect(items(page).getByRole('link')).toHaveText(['Essay']);
  });

  test('search finds a bank task across folders with its folder path', async ({ page, deployment }) => {
    const place = await ownTaskPlace(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const unit = await createFolder(deployment, tutor, 'Unit 1');
    await createOwnTask(deployment, tutor, 'Find the roots', place, 1, unit);
    await openLibrary(page, tutor);

    await page.getByRole('searchbox', { name: 'Search the library' }).fill('roots');

    const results = page.getByRole('table', { name: 'Search results', exact: true });
    await expect(results.getByRole('row').filter({ hasText: 'Find the roots' })).toContainText('Library / Unit 1');
    await expect(results.getByRole('link')).toHaveText(['Find the roots']);
  });
});
