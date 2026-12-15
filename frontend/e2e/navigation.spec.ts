import type { Locator, Page } from '@playwright/test';

import { type TestAccount, signInThroughTheApi } from './accounts.ts';
import type { Deployment } from './deployment.ts';
import { diagnosedTest as test, expect, seedVerifiedUser } from './fixtures.ts';
import { createFolder, createReadyTemplate } from './homework.ts';
import { createCard, createGroup, seedActiveStudent } from './tutoring.ts';

interface NestedPage {
  readonly name: string;
  readonly back: string;
  readonly address: (deployment: Deployment, tutor: TestAccount) => Promise<string>;
}

const nestedPages: readonly NestedPage[] = [
  {
    name: 'a student card',
    back: 'All students',
    address: async (deployment, tutor) => `/students/${(await createCard(deployment, tutor, 'Anna', null)).id}`,
  },
  {
    name: 'a group',
    back: 'All groups',
    address: async (deployment, tutor): Promise<string> => {
      const member = await seedActiveStudent(deployment, tutor, 'Anna');
      return `/groups/${await createGroup(deployment, tutor, 'Evening group', [member.cardId])}`;
    },
  },
  { name: 'the new lesson form', back: 'Back to the schedule', address: () => Promise.resolve('/schedule/new') },
  { name: 'the new task form', back: 'Back to the library', address: () => Promise.resolve('/homework/new-task') },
  { name: 'the issue form', back: 'Back to the library', address: () => Promise.resolve('/homework/issue') },
  {
    name: 'the builder',
    back: 'Back to the library',
    address: async (deployment, tutor) =>
      `/homework/templates/${(await createReadyTemplate(deployment, tutor, 'Fractions')).id}`,
  },
  { name: 'the basket', back: 'Back to the bank', address: () => Promise.resolve('/bank/basket') },
  { name: 'a new own bank task', back: 'Back to the bank', address: () => Promise.resolve('/bank/tasks/new') },
];

interface HeldRequest {
  readonly arrived: Promise<void>;
  readonly release: () => void;
}

async function holdTheCard(page: Page, cardId: string): Promise<HeldRequest> {
  let release = (): void => undefined;
  let markArrived = (): void => undefined;
  const arrived = new Promise<void>((resolve): void => {
    markArrived = resolve;
  });
  const released = new Promise<void>((resolve): void => {
    release = resolve;
  });
  await page.route(`**/api/v1/students/${cardId}`, async (route): Promise<void> => {
    markArrived();
    await released;
    await route.continue();
  });
  return { arrived, release };
}

const backButtonAndGap = 44 + 12;

function header(page: Page): Locator {
  return page.getByRole('main').locator('article > header');
}

function heading(page: Page): Locator {
  return page.getByRole('heading', { level: 1 });
}

for (const width of [375, 1280] as const) {
  for (const nested of nestedPages) {
    test(`every nested page shows the back button before its heading: ${nested.name} at ${String(width)} px`, async ({
      page,
      deployment,
    }) => {
      const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
      const address = await nested.address(deployment, tutor);
      await page.setViewportSize({ width, height: 800 });
      await signInThroughTheApi(page, tutor);

      await page.goto(address);

      const back = header(page).getByRole('link', { name: nested.back, exact: true });
      await expect(back).toBeVisible();
      const backBox = await back.boundingBox();
      const headingBox = await heading(page).boundingBox();
      expect(backBox?.height).toBe(44);
      expect(backBox?.width).toBe(44);
      expect((backBox?.x ?? Infinity) + (backBox?.width ?? 0)).toBeLessThanOrEqual(headingBox?.x ?? -Infinity);
    });
  }
}

test('a long student name takes the whole line beside the back button on a phone', async ({ page, deployment }) => {
  const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
  const card = await createCard(deployment, tutor, 'Anastasia Konstantinovna Verkhovtseva', null);
  await page.setViewportSize({ width: 375, height: 800 });
  await signInThroughTheApi(page, tutor);

  await page.goto(`/students/${card.id}`);

  await expect(heading(page)).toHaveText('Anastasia Konstantinovna Verkhovtseva');
  const headerBox = await header(page).boundingBox();
  const headingBox = await heading(page).boundingBox();
  expect(headingBox?.width ?? 0).toBeGreaterThanOrEqual((headerBox?.width ?? Infinity) - backButtonAndGap - 1);
});

test('the back button shows while the student card loads', async ({ page, deployment }) => {
  const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
  const card = await createCard(deployment, tutor, 'Anna', null);
  await signInThroughTheApi(page, tutor);
  const held = await holdTheCard(page, card.id);

  try {
    await page.goto(`/students/${card.id}`);
    await held.arrived;

    await expect(header(page).getByRole('link', { name: 'All students', exact: true })).toBeVisible();
    await expect(heading(page)).toHaveText('Student card');
  } finally {
    held.release();
  }
});

test('the back button shows after the student card is not found', async ({ page, deployment, diagnostics }) => {
  const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
  const missing = crypto.randomUUID();
  await signInThroughTheApi(page, tutor);
  diagnostics.expectFailure({ method: 'GET', path: `/api/v1/students/${missing}`, status: 404 });

  await page.goto(`/students/${missing}`);

  await expect(heading(page)).toHaveText('Page not found');
  await expect(header(page).getByRole('link', { name: 'All students', exact: true })).toBeVisible();
});

test('Back from a student card focuses the Students heading', async ({ page, deployment }) => {
  const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
  const card = await createCard(deployment, tutor, 'Anna', null);
  await signInThroughTheApi(page, tutor);
  await page.goto(`/students/${card.id}`);
  const back = header(page).getByRole('link', { name: 'All students', exact: true });
  await expect(heading(page)).toHaveText('Anna');

  await back.click();

  await expect(page).toHaveURL(/\/students$/);
  await expect(heading(page)).toBeFocused();
  await expect(heading(page)).toHaveText('Students');
});

test('Back from the basket opened from the own bank returns to the own bank', async ({ page, deployment }) => {
  const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
  await signInThroughTheApi(page, tutor);
  await page.goto('/bank?bank=own');
  await page.getByRole('link', { name: /^Selection/ }).click();
  const back = header(page).getByRole('link', { name: 'Back to the bank', exact: true });
  await expect(back).toBeVisible();

  await back.click();

  await expect(page).toHaveURL(/\/bank\?bank=own$/);
});

test('Back from the issue form opened from a group returns to the group', async ({ page, deployment }) => {
  const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
  const member = await seedActiveStudent(deployment, tutor, 'Anna');
  const groupId = await createGroup(deployment, tutor, 'Evening group', [member.cardId]);
  await createReadyTemplate(deployment, tutor, 'Fractions');
  await signInThroughTheApi(page, tutor);
  await page.goto(`/groups/${groupId}?tab=homework`);
  await page.getByRole('button', { name: 'Issue to this group', exact: true }).click();
  const back = header(page).getByRole('link', { name: 'Back to the group', exact: true });
  await expect(back).toBeVisible();

  await back.click();

  await expect(page).toHaveURL(`/groups/${groupId}?tab=homework`);
  await expect(page.getByRole('button', { name: 'Issue to this group', exact: true })).toBeFocused();
});

test('Back from the builder of a template in a folder returns to that folder', async ({ page, deployment }) => {
  const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
  const folderId = await createFolder(deployment, tutor, 'Algebra');
  const template = await createReadyTemplate(deployment, tutor, 'Fractions', folderId);
  await signInThroughTheApi(page, tutor);
  await page.goto(`/homework/templates/${template.id}`);
  await page.getByRole('heading', { level: 1, name: 'Fractions' }).waitFor();

  await header(page).getByRole('link', { name: 'Back to the folder “\u2068Algebra\u2069”', exact: true }).click();

  await expect(page).toHaveURL(new RegExp(`/homework/library\\?folder=${folderId}$`));
  await expect(heading(page)).toBeFocused();
});
