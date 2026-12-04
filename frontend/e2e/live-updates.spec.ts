import type { Locator, Page } from '@playwright/test';

import { type TestAccount, newTestAccount, signInThroughTheApi } from './accounts.ts';
import type { Deployment } from './deployment.ts';
import { chooseFromPageMenu, diagnosedTest as test, expect, seedVerifiedUser } from './fixtures.ts';
import { accountId, waitForSockets } from './realtime.ts';
import {
  confirmInTheOwnBrowser,
  createCard,
  createGroup,
  endRelationship,
  seedActiveStudent,
  decideJoinRequest,
  removeStudent,
  renameGroup,
  seedJoinRequests,
  signUpOnInvitation,
} from './tutoring.ts';

function joinRequests(page: Page): Locator {
  return page.getByRole('region', { name: 'Требует внимания' });
}

function acceptButton(page: Page, name: string): Locator {
  return joinRequests(page).getByRole('button', { name: `Принять: ${name}` });
}

interface RequestsOnToday {
  readonly maria: TestAccount;
  readonly shown: readonly TestAccount[];
}

async function requestsOnToday(page: Page, deployment: Deployment, count: number): Promise<RequestsOnToday> {
  const maria = await seedVerifiedUser(deployment, 'Мария');
  const requesters = await seedJoinRequests(deployment, maria, count);
  await signInThroughTheApi(page, maria);
  await page.goto('/today');
  const rows = joinRequests(page).getByRole('listitem');
  await expect(rows).toHaveCount(count);
  await waitForSockets(deployment, await accountId(deployment, maria), 1);
  const texts = await rows.allTextContents();
  const shown = texts.map((text) => {
    const found = requesters.find((candidate) => text.includes(candidate.email));
    if (found === undefined) {
      throw new Error('a shown request belongs to no seeded requester');
    }
    return found;
  });
  return { maria, shown };
}

function shownAt(shown: readonly TestAccount[], index: number): TestAccount {
  const found = shown[index];
  if (found === undefined) {
    throw new Error(`no request is shown at ${String(index)}`);
  }
  return found;
}

test('live updates › removing the focused request row moves focus to the next row', async ({ page, deployment }) => {
  const { maria, shown } = await requestsOnToday(page, deployment, 3);
  await acceptButton(page, shownAt(shown, 1).name).focus();

  await decideJoinRequest(deployment, maria, shownAt(shown, 1).email, 'accept');

  await expect(acceptButton(page, shownAt(shown, 2).name)).toBeFocused();
  await expect(joinRequests(page).getByRole('listitem')).toHaveCount(2);
});

test('live updates › removing the focused request row moves focus to the previous row when it was the last', async ({
  page,
  deployment,
}) => {
  const { maria, shown } = await requestsOnToday(page, deployment, 2);
  await acceptButton(page, shownAt(shown, 1).name).focus();

  await decideJoinRequest(deployment, maria, shownAt(shown, 1).email, 'decline');

  await expect(acceptButton(page, shownAt(shown, 0).name)).toBeFocused();
});

test('live updates › removing the focused request row moves focus to the list heading when it was the only row', async ({
  page,
  deployment,
}) => {
  const { maria, shown } = await requestsOnToday(page, deployment, 1);
  await acceptButton(page, shownAt(shown, 0).name).focus();

  await decideJoinRequest(deployment, maria, shownAt(shown, 0).email, 'block');

  await expect(joinRequests(page).getByRole('heading', { name: 'Требует внимания' })).toBeFocused();
  await expect(joinRequests(page).getByText('Ничего не требует вашего внимания')).toBeVisible();
});

test('live updates › a dialog whose student was removed closes onto the notice', async ({
  page,
  deployment,
  diagnostics,
}) => {
  const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
  const boris = newTestAccount('Boris Account', 'student');
  const card = await createCard(deployment, pavel, 'Boris', boris.email);
  await signUpOnInvitation(deployment, card.link, boris, 'en');
  await signInThroughTheApi(page, pavel);
  await page.goto(`/students/${card.id}`);
  await chooseFromPageMenu(page, 'Card actions', 'End working together');
  await expect(page.getByRole('dialog', { name: 'End working together?' })).toBeVisible();
  await waitForSockets(deployment, await accountId(deployment, pavel), 1);
  diagnostics.expectFailure({ method: 'GET', path: `/api/v1/students/${card.id}`, status: 404 });

  await removeStudent(deployment, pavel, card.id);

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'This student is no longer on your list.' })).toBeFocused();
  await expect(page.getByRole('main').getByRole('link', { name: 'All students' })).toBeVisible();
});

test('live updates › a card whose state changed while its dialog was open closes the dialog onto the changed notice', async ({
  page,
  deployment,
  control,
}) => {
  const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
  const boris = newTestAccount('Boris Account', 'student');
  const card = await createCard(deployment, pavel, 'Boris', boris.email);
  await signUpOnInvitation(deployment, card.link, boris, 'en');
  await signInThroughTheApi(page, pavel);
  await page.goto(`/students/${card.id}`);
  await chooseFromPageMenu(page, 'Card actions', 'End working together');
  await expect(page.getByRole('dialog', { name: 'End working together?' })).toBeVisible();
  await waitForSockets(deployment, await accountId(deployment, pavel), 1);

  await confirmInTheOwnBrowser(deployment, control, boris);

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'This card changed in the meantime.' })).toBeFocused();
  await expect(page.getByRole('main').getByText('Email not confirmed')).toHaveCount(0);
});

test('live updates › a stop dialog whose tutor removed the link closes onto the notice', async ({
  page,
  deployment,
}) => {
  const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
  const boris = newTestAccount('Boris', 'student');
  const card = await createCard(deployment, pavel, 'Boris', boris.email);
  await signUpOnInvitation(deployment, card.link, boris, 'en');
  await signInThroughTheApi(page, boris);
  await page.goto('/tutors');
  await page.getByRole('button', { name: 'More actions for Pavel' }).click();
  await page.getByRole('button', { name: 'Stop studying' }).click();
  await expect(page.getByRole('dialog', { name: 'Stop studying with this tutor?' })).toBeVisible();
  await waitForSockets(deployment, await accountId(deployment, boris), 1);

  await removeStudent(deployment, pavel, card.id);

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'The link to the tutor was removed.' })).toBeFocused();
  await expect(page.getByRole('main').getByText('No tutor yet.')).toBeVisible();
});

test('live updates › a stop dialog whose tutor ended the relationship closes onto the changed notice', async ({
  page,
  deployment,
}) => {
  const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
  const { student: anna, cardId } = await seedActiveStudent(deployment, pavel, 'Anna');
  await signInThroughTheApi(page, anna);
  await page.goto('/tutors');
  await page.getByRole('button', { name: 'More actions for Pavel' }).click();
  await page.getByRole('button', { name: 'Stop studying' }).click();
  await expect(page.getByRole('dialog', { name: 'Stop studying with this tutor?' })).toBeVisible();
  await waitForSockets(deployment, await accountId(deployment, anna), 1);

  await endRelationship(deployment, pavel, cardId);

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'Your tutors changed in the meantime. The list below is up to date.' }),
  ).toBeFocused();
});

test('live updates › removing the focused group member moves focus to the next member', async ({
  page,
  deployment,
}) => {
  const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
  const anna = await seedActiveStudent(deployment, pavel, 'Anna');
  const boris = await seedActiveStudent(deployment, pavel, 'Boris');
  const groupId = await createGroup(deployment, pavel, 'B1 evening', [anna.cardId, boris.cardId]);
  await signInThroughTheApi(page, pavel);
  await page.goto(`/groups/${groupId}`);
  const members = page.getByRole('list', { name: 'Students' });
  await expect(members.getByRole('listitem')).toHaveCount(2);
  await waitForSockets(deployment, await accountId(deployment, pavel), 1);
  const shown = await members.getByRole('link').allTextContents();
  const [focusedName = '', nextName = ''] = shown;
  const focusedCard = focusedName === 'Anna' ? anna.cardId : boris.cardId;
  await members.getByRole('link', { name: focusedName }).focus();

  await endRelationship(deployment, pavel, focusedCard);

  await expect(members.getByRole('link', { name: nextName })).toBeFocused();
  await expect(members.getByRole('listitem')).toHaveCount(1);
});

interface SearchedGroups {
  readonly pavel: TestAccount;
  readonly cardId: string;
  readonly ids: ReadonlyMap<string, string>;
  readonly shown: readonly string[];
}

async function groupsSearchedFor(
  page: Page,
  deployment: Deployment,
  names: readonly string[],
  search: string,
): Promise<SearchedGroups> {
  const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
  const { cardId } = await seedActiveStudent(deployment, pavel, 'Anna');
  const created = await Promise.all(
    names.map(async (name) => [name, await createGroup(deployment, pavel, name, [])] as const),
  );
  const ids = new Map(created);
  await signInThroughTheApi(page, pavel);
  await page.goto('/groups');
  const list = groupList(page);
  await expect(list.getByRole('link')).toHaveCount(names.length);
  await waitForSockets(deployment, await accountId(deployment, pavel), 1);
  await page.getByRole('searchbox', { name: 'Group name' }).fill(search);
  const matching = names.filter((name) => name.toLowerCase().includes(search.toLowerCase()));
  await expect(list.getByRole('link')).toHaveCount(matching.length);
  const shown = await list.getByRole('link').allTextContents();
  return { pavel, cardId, ids, shown };
}

function groupList(page: Page): Locator {
  return page.getByRole('table', { name: 'Groups' });
}

function shownGroupAt(shown: readonly string[], index: number): string {
  const found = shown[index];
  if (found === undefined) {
    throw new Error(`no group is shown at ${String(index)}`);
  }
  return found;
}

async function renameElsewhere(
  page: Page,
  deployment: Deployment,
  searched: SearchedGroups,
  from: string,
  to: string,
): Promise<void> {
  const id = searched.ids.get(from);
  if (id === undefined) {
    throw new Error(`no group named ${from} was seeded`);
  }
  await renameGroup(deployment, searched.pavel, id, to);
  await expect(groupList(page).getByRole('link', { name: from })).toBeVisible();
}

test('live updates › a groups refetch that removes the focused row moves focus to the row that took its place', async ({
  page,
  deployment,
}) => {
  const searched = await groupsSearchedFor(
    page,
    deployment,
    ['Evening algebra', 'Algebra club', 'Chemistry'],
    'algebra',
  );
  const focused = shownGroupAt(searched.shown, 0);
  const next = shownGroupAt(searched.shown, 1);
  await renameElsewhere(page, deployment, searched, focused, 'Geometry club');
  await groupList(page).getByRole('link', { name: focused }).focus();

  await endRelationship(deployment, searched.pavel, searched.cardId);

  await expect(groupList(page).getByRole('link', { name: next })).toBeFocused();
  await expect(groupList(page).getByRole('link')).toHaveCount(1);
});

test('live updates › a groups refetch that removes the last shown row moves focus to the page heading', async ({
  page,
  deployment,
}) => {
  const searched = await groupsSearchedFor(page, deployment, ['Evening algebra', 'Chemistry'], 'algebra');
  await renameElsewhere(page, deployment, searched, 'Evening algebra', 'Evening physics');
  await groupList(page).getByRole('link', { name: 'Evening algebra' }).focus();

  await endRelationship(deployment, searched.pavel, searched.cardId);

  await expect(page.getByRole('heading', { level: 1, name: 'Groups' })).toBeFocused();
  await expect(page.getByText('No groups match')).toBeVisible();
});
