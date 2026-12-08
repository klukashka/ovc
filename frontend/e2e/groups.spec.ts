import type { Locator, Page } from '@playwright/test';

import { type TestAccount, newTestAccount, pageLoaded, signInThroughTheApi } from './accounts.ts';
import type { Deployment } from './deployment.ts';
import {
  chooseFromPageMenu,
  diagnosedTest as test,
  expect,
  expectRowsNamed,
  pageMenuButton,
  seedVerifiedUser,
  signUpAndConfirmTutor,
  tableRows,
} from './fixtures.ts';
import { busyControls, recordBusyControls } from './observers.ts';
import { expectDangerConfirmation, expectLastDangerItem, openedMenu } from './dangerActions.ts';
import { channelOf } from './messages.ts';
import {
  expectRefetchedAfterTheSocketIsReady,
  expectSettledAfterTheSocketIsReady,
  studentListQueryPaths,
  trafficAfterReady,
} from './realtime.ts';
import {
  addDays,
  cancelThisLesson,
  isoWeekday,
  localDate,
  scheduleLessons,
  scheduleLessonsWithIds,
} from './schedule.ts';
import {
  accessToken,
  addToGroup,
  archiveGroup,
  callApi,
  cardState,
  createCard,
  createGroup,
  endRelationship,
  groupMemberNames,
  seedActiveStudent,
  seedBlockedStudent,
  seedEmptyGroups,
  unarchiveGroup,
  signUpActiveStudentOnInvitation,
  signUpStudentThroughCode,
} from './tutoring.ts';

const unknownGroupId = '00000000-0000-4000-8000-00000000abcd';

async function cardBeyondTheFirstPage(
  deployment: Deployment,
  tutor: TestAccount,
  cardIds: readonly string[],
): Promise<string> {
  const firstPage = await callApi(deployment, await accessToken(deployment, tutor), 'GET', '/students?state=active');
  const items: unknown =
    typeof firstPage.body === 'object' && firstPage.body !== null && 'items' in firstPage.body
      ? firstPage.body.items
      : [];
  const listed = new Set(
    (Array.isArray(items) ? items : []).map((item: unknown) =>
      typeof item === 'object' && item !== null && 'id' in item ? String(item.id) : '',
    ),
  );
  const beyond = cardIds.find((id) => !listed.has(id));
  if (beyond === undefined) {
    throw new Error('every card is on the first page');
  }
  return beyond;
}

function studentName(cardIds: readonly string[], cardId: string): string {
  return `Student ${String(cardIds.indexOf(cardId) + 1).padStart(2, '0')}`;
}

async function groupWithTwoFutureLessons(
  deployment: Deployment,
  now: () => Promise<number>,
): Promise<{ readonly pavel: TestAccount; readonly annaCard: string; readonly groupId: string }> {
  const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
  const anna = await seedActiveStudent(deployment, pavel, 'Anna');
  const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
  const tomorrow = addDays(localDate(await now(), 'Europe/Moscow'), 1);
  await scheduleLessons(deployment, pavel, {
    group_id: groupId,
    title: 'Lesson Evening algebra',
    date: tomorrow,
    start: '18:00',
    duration_minutes: 60,
    weekdays: [isoWeekday(tomorrow)],
    count: 2,
  });
  return { pavel, annaCard: anna.cardId, groupId };
}

async function groupPageWithLessons(
  page: Page,
  deployment: Deployment,
  now: () => Promise<number>,
  starts: readonly string[],
): Promise<{ readonly pavel: TestAccount; readonly lessonIds: readonly string[]; readonly lessons: Locator }> {
  const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
  const anna = await seedActiveStudent(deployment, pavel, 'Anna');
  const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
  const tomorrow = addDays(localDate(await now(), 'Europe/Moscow'), 1);
  const lessonIds: string[] = [];
  for (const start of starts) {
    const [lesson] = await scheduleLessonsWithIds(deployment, pavel, {
      group_id: groupId,
      title: `Lesson at ${start}`,
      date: tomorrow,
      start,
      duration_minutes: 60,
    });
    if (lesson === undefined) {
      throw new Error('no lesson was scheduled');
    }
    lessonIds.push(lesson.id);
  }
  await signInThroughTheApi(page, pavel);
  const traffic = trafficAfterReady(page, [`/api/v1/groups/${groupId}`]);
  await traffic.initialize();
  await page.goto(`/groups/${groupId}`);
  await expectRefetchedAfterTheSocketIsReady(traffic);
  const lessons = page.getByRole('list', { name: 'Next lessons', exact: true }).getByRole('link');
  return { pavel, lessonIds, lessons };
}

function members(page: Page, name: string): Locator {
  return page.getByRole('list', { name, exact: true }).getByRole('listitem');
}

function memberMenu(page: Page, name: string): Locator {
  return page.getByRole('button', { name: `Actions for ${name}`, exact: true });
}

function removalDialog(page: Page, name: string, group: string): Locator {
  return page.getByRole('dialog', { name: `Remove ${name} from ${group}?` });
}

async function openRemoval(page: Page, name: string, group: string): Promise<Locator> {
  await memberMenu(page, name).click();
  await openedMenu(page).getByRole('button', { name: 'Remove from group', exact: true }).click();
  return removalDialog(page, name, group);
}

async function removeMember(page: Page, name: string, group: string): Promise<void> {
  const dialog = await openRemoval(page, name, group);
  await dialog.getByRole('button', { name: 'Remove from group', exact: true }).click();
}

function archiveDialog(page: Page, group: string): Locator {
  return page.getByRole('dialog', { name: `Archive ${group}?` });
}

async function archiveThroughTheDialog(page: Page, group: string): Promise<void> {
  await chooseFromPageMenu(page, 'Group actions', 'Archive group');
  await archiveDialog(page, group).getByRole('button', { name: 'Archive group', exact: true }).click();
}

function countRequests(page: Page, method: string, path: string): () => number {
  let count = 0;
  page.on('request', (request) => {
    if (request.method() === method && new URL(request.url()).pathname === path) {
      count += 1;
    }
  });
  return () => count;
}

const searchedGroups = ['Evening algebra', 'Morning grammar', 'Spring algebra'];

function groupSearch(page: Page, region: string, label: string): Locator {
  return page.getByRole('search', { name: region, exact: true }).getByRole('searchbox', { name: label, exact: true });
}

async function groupsWithAnArchivedOne(page: Page, deployment: Deployment): Promise<Locator> {
  const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
  await createGroup(deployment, pavel, 'Evening algebra', []);
  await createGroup(deployment, pavel, 'Morning grammar', []);
  const archivedId = await createGroup(deployment, pavel, 'Spring algebra', []);
  await archiveGroup(deployment, pavel, archivedId);
  await signInThroughTheApi(page, pavel);
  const traffic = trafficAfterReady(page, ['/api/v1/groups']);
  await traffic.initialize();
  await page.goto('/groups');
  await expectRefetchedAfterTheSocketIsReady(traffic);
  await expectRowsNamed(tableRows(page, 'Groups'), searchedGroups);
  return groupSearch(page, 'Search groups', 'Group name');
}

test.describe('Maria in Russian', () => {
  test.use({
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
    viewport: { width: 1280, height: 800 },
    colorScheme: 'light',
  });

  test('pilot-2 › step 4 Maria creates the group B1 evening with Anna and Boris', async ({
    page,
    deployment,
    control,
  }) => {
    const maria = await signUpAndConfirmTutor(deployment, 'Мария');
    const anna = await signUpActiveStudentOnInvitation(deployment, control, maria, 'Анна', 'ru');
    const boris = await signUpStudentThroughCode(deployment, control, maria, 'Boris', 'en');
    await signInThroughTheApi(page, maria);
    await page.goto('/groups');
    await expect(page.getByRole('heading', { level: 2, name: 'Групп пока нет' })).toBeVisible();

    await page.getByRole('button', { name: 'Новая группа' }).click();
    const dialog = page.getByRole('dialog', { name: 'Новая группа' });
    await expect(dialog.getByLabel('Название')).toBeFocused();
    await dialog.getByLabel('Название').fill('B1 evening');
    await dialog.getByRole('radio', { name: 'Зелёный' }).check();
    await dialog.getByRole('checkbox', { name: 'Анна' }).check();
    await dialog.getByRole('checkbox', { name: 'Boris' }).check();
    await expect(dialog.getByText('Выбрано: 2 из 30')).toBeVisible();
    await dialog.getByRole('button', { name: 'Создать группу' }).click();

    await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'B1 evening' })).toBeFocused();
    await expectRowsNamed(members(page, 'Ученики'), ['Анна', 'Boris']);
    expect(await cardState(deployment, maria, anna.cardId)).toEqual({ state: 'active', groups: ['B1 evening'] });
    expect(await cardState(deployment, maria, boris.cardId)).toEqual({ state: 'active', groups: ['B1 evening'] });
    await page.getByRole('link', { name: 'Все группы' }).click();
    await expect(tableRows(page, 'Группы')).toHaveText([/B1 evening.*2 ученика/]);
    await page.goto('/messages');
    await expect(
      page.getByRole('region', { name: 'Чаты', exact: true }).getByRole('link').filter({ hasText: 'B1 evening' }),
    ).toBeVisible();
  });
});

const blockedMarkup = '<img src=x onerror="document.title=1"><b>Ученик</b>';

interface PhoneLists {
  readonly groupHeaders: readonly string[];
  readonly groupRowHeader: string;
  readonly memberLinkHeight: number;
  readonly titleBottom: number;
  readonly groupActionsTop: number;
  readonly blockedHeaders: number;
  readonly blockedRowHeader: string;
  readonly blockedInjected: number;
  readonly copyWidth: number;
  readonly invitationWidth: number;
}

async function boxOf(
  locator: Locator,
): Promise<{ readonly top: number; readonly bottom: number; readonly width: number }> {
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error('the element has no layout box');
  }
  return { top: box.y, bottom: box.y + box.height, width: box.width };
}

async function phoneListsOfGroupsAndTeaching(page: Page, groupId: string, invitedCardId: string): Promise<PhoneLists> {
  await page.goto('/groups');
  const groupRow = tableRows(page, 'Группы').first();
  await groupRow.waitFor();
  const groupHeaders = await page.getByRole('table', { name: 'Группы' }).getByRole('columnheader').allInnerTexts();
  const groupRowHeader = await groupRow.getByRole('rowheader').innerText();
  await page.goto(`/groups/${groupId}`);
  const memberLink = members(page, 'Ученики').first().getByRole('link');
  await memberLink.waitFor();
  const memberLinkBox = await boxOf(memberLink);
  const titleBottom = (await boxOf(page.getByRole('heading', { level: 1, name: 'B1 вечер' }))).bottom;
  const groupActionsTop = (await boxOf(page.getByRole('button', { name: 'Действия с группой' }))).top;
  await pageLoaded(page);
  await page.goto(`/students/${invitedCardId}`);
  const invitation = page.getByRole('region', { name: 'Ссылка-приглашение' });
  const copy = invitation.getByRole('button', { name: 'Скопировать ссылку' });
  await copy.waitFor();
  const copyWidth = (await boxOf(copy)).width;
  const invitationWidth = (await boxOf(invitation)).width;
  await pageLoaded(page);
  await page.goto('/settings/teaching');
  const blockedRow = tableRows(page, 'Заблокированные ученики').first();
  await blockedRow.waitFor();
  return {
    groupHeaders,
    groupRowHeader,
    memberLinkHeight: memberLinkBox.bottom - memberLinkBox.top,
    titleBottom,
    groupActionsTop,
    copyWidth,
    invitationWidth,
    blockedInjected: await blockedRow.locator('img, b').count(),
    blockedHeaders: await page
      .getByRole('table', { name: 'Заблокированные ученики' })
      .getByRole('columnheader')
      .count(),
    blockedRowHeader: await blockedRow.getByRole('rowheader').innerText(),
  };
}

test.describe('on a phone in Russian', () => {
  test.use({
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
    viewport: { width: 360, height: 780 },
    colorScheme: 'dark',
  });

  test('at 360 px Groups keeps one column with the details under the name, the group page puts its actions below the title with 44 px member targets, the card’s Copy fills the invitation block and the blocked list keeps its date and a markup name as text under the name', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Мария', 'ru');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Анна', 'ru');
    const groupId = await createGroup(deployment, tutor, 'B1 вечер', [cardId]);
    await seedBlockedStudent(deployment, tutor, blockedMarkup);
    const invited = await createCard(deployment, tutor, 'Тимур', newTestAccount('Тимур', 'student').email);
    await signInThroughTheApi(page, tutor);

    const shown = await phoneListsOfGroupsAndTeaching(page, groupId, invited.id);

    expect(shown.groupHeaders).toEqual(['Название']);
    expect(shown.groupRowHeader).toContain('B1 вечер');
    expect(shown.groupRowHeader).toContain('1 ученик');
    expect(shown.memberLinkHeight).toBeGreaterThanOrEqual(44);
    expect(shown.groupActionsTop).toBeGreaterThanOrEqual(shown.titleBottom);
    expect(shown.copyWidth).toBeGreaterThanOrEqual(shown.invitationWidth - 1);
    expect(shown.blockedHeaders).toBe(2);
    expect(shown.blockedRowHeader).toContain(blockedMarkup);
    expect(shown.blockedRowHeader).toContain('В списке с');
    expect(shown.blockedInjected).toBe(0);
  });

  test('at 360 px the Groups search spans the width above the table, filters it, and nothing scrolls sideways', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Мария', 'ru');
    await createGroup(deployment, tutor, 'B1 вечер', []);
    await createGroup(deployment, tutor, 'A2 утро', []);
    await signInThroughTheApi(page, tutor);
    await page.goto('/groups');
    const rows = tableRows(page, 'Группы');
    await expectRowsNamed(rows, ['B1 вечер', 'A2 утро']);
    const field = groupSearch(page, 'Поиск групп', 'Название группы');

    await field.fill('b1');

    await expectRowsNamed(rows, ['B1 вечер']);
    const fieldBox = await boxOf(field);
    const tableBox = await boxOf(page.getByRole('table', { name: 'Группы', exact: true }));
    expect(fieldBox.width).toBeGreaterThanOrEqual(tableBox.width - 1);
    expect(fieldBox.bottom).toBeLessThan(tableBox.top);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
    ).toBe(true);
  });
});

test.describe('in English', () => {
  test.use({ locale: 'en-GB', colorScheme: 'dark' });

  test('groups › while its texts load the group page keeps its heading, which keeps focus once they arrive', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    await signInThroughTheApi(page, pavel);
    const traffic = trafficAfterReady(page, studentListQueryPaths);
    await page.goto('/students');
    await expectSettledAfterTheSocketIsReady(page, traffic);
    const held = page.waitForRequest(/\/assets\/texts\.(en|ru)-[^/]+\.js$/);
    await page.route(/\/assets\/texts\.(en|ru)-[^/]+\.js$/, async (route) => {
      await released;
      await route.continue();
    });
    await page.getByRole('link', { name: 'Groups', exact: true }).first().click();
    await held;
    await page.waitForFunction(
      () => document.activeElement instanceof HTMLHeadingElement && document.activeElement.matches('main h1'),
    );
    const listWhileLoading = await page.getByRole('table').count();

    release();

    expect(listWhileLoading).toBe(0);
    await expect(page.getByRole('link', { name: 'Evening algebra' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Groups' })).toBeFocused();
  });

  test('groups › removing a student moves focus to Add back and says what is not restored', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const boris = await seedActiveStudent(deployment, pavel, 'Boris');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId, boris.cardId]);
    await recordBusyControls(page);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    const groupMembers = members(page, 'Students');
    await expectRowsNamed(groupMembers, ['Anna', 'Boris']);

    await removeMember(page, 'Boris', 'Evening algebra');

    await expect(page.getByRole('button', { name: 'Add back' })).toBeFocused();
    await expect(page.getByRole('status').filter({ hasText: 'Removed from the group: Boris.' })).toContainText(
      'Their unsent files in the group chat are not restored.',
    );
    await expect(groupMembers).toHaveText([/Anna/]);
    expect(await busyControls(page)).toEqual([['Remove from group']]);
    expect(await cardState(deployment, pavel, boris.cardId)).toEqual({ state: 'active', groups: [] });
  });

  test('groups › Remove from group is the only item of the member’s menu, styled as dangerous', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await expectRowsNamed(members(page, 'Students'), ['Anna']);

    await memberMenu(page, 'Anna').click();

    await expectLastDangerItem(page, 'Remove from group', false);
    await expect(page.getByRole('button', { name: 'Remove from the group: Anna' })).toHaveCount(0);
  });

  test('groups › the removal dialog names the member and the group, says what changes and opens on Cancel', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await expectRowsNamed(members(page, 'Students'), ['Anna']);

    const dialog = await openRemoval(page, 'Anna', 'Evening algebra');

    await expectDangerConfirmation(dialog, 'Remove from group', 'Cancel');
    await expect(dialog).toContainText('Your data export and theirs, if any, are withdrawn. They are not notified.');
  });

  test('groups › Cancel and Escape close the removal dialog onto the member’s menu and remove nobody', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await expectRowsNamed(members(page, 'Students'), ['Anna']);

    const cancelled = await openRemoval(page, 'Anna', 'Evening algebra');
    await cancelled.getByRole('button', { name: 'Cancel' }).click();
    await expect(cancelled).toBeHidden();
    await expect(memberMenu(page, 'Anna')).toBeFocused();
    const escaped = await openRemoval(page, 'Anna', 'Evening algebra');
    await page.keyboard.press('Escape');

    await expect(escaped).toBeHidden();
    await expect(memberMenu(page, 'Anna')).toBeFocused();
    expect(await groupMemberNames(deployment, pavel, groupId)).toEqual(['Anna']);
  });

  test('groups › a member whose relationship ends elsewhere while the removal dialog is open closes it without a request', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const boris = await seedActiveStudent(deployment, pavel, 'Boris');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId, boris.cardId]);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await expectRowsNamed(members(page, 'Students'), ['Anna', 'Boris']);
    const patches = countRequests(page, 'PATCH', `/api/v1/groups/${groupId}`);
    const dialog = await openRemoval(page, 'Boris', 'Evening algebra');

    await endRelationship(deployment, pavel, boris.cardId);

    await expect(dialog).toBeHidden();
    await expect(page.getByText('This group changed in the meantime. Its current state is shown below.')).toBeFocused();
    await expectRowsNamed(members(page, 'Students'), ['Anna']);
    expect(patches()).toBe(0);
  });

  test('groups › archiving is the last item of Group actions after a separator and always asks first', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await expectRowsNamed(members(page, 'Students'), ['Anna']);
    await pageMenuButton(page, 'Group actions').click();
    await expectLastDangerItem(page, 'Archive group', true);

    await openedMenu(page).getByRole('button', { name: 'Archive group', exact: true }).click();

    const dialog = archiveDialog(page, 'Evening algebra');
    await expectDangerConfirmation(dialog, 'Archive group', 'Cancel');
    await expect(dialog).toContainText('Nobody is notified.');
    expect(await cardState(deployment, pavel, anna.cardId)).toEqual({ state: 'active', groups: ['Evening algebra'] });
  });

  test('groups › a group archived elsewhere while the archive dialog is open closes it without a request', async ({
    page,
    deployment,
    control,
  }) => {
    const { pavel, groupId } = await groupWithTwoFutureLessons(deployment, control.now);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await expect(pageMenuButton(page, 'Group actions')).toBeVisible();
    const archives = countRequests(page, 'POST', `/api/v1/groups/${groupId}/archive`);
    await chooseFromPageMenu(page, 'Group actions', 'Archive group');
    const dialog = archiveDialog(page, 'Evening algebra');
    await expect(dialog).toBeVisible();

    await archiveGroup(deployment, pavel, groupId);

    await expect(dialog).toBeHidden();
    await expect(page.getByText('This group changed in the meantime. Its current state is shown below.')).toBeFocused();
    await expect(page.getByRole('main').getByText('Archived', { exact: true })).toBeVisible();
    expect(archives()).toBe(0);
  });

  test('groups › a lesson scheduled elsewhere while the archive dialog says nothing is cancelled closes it without a request', async ({
    page,
    deployment,
    control,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await expectRowsNamed(members(page, 'Students'), ['Anna']);
    const archives = countRequests(page, 'POST', `/api/v1/groups/${groupId}/archive`);
    await chooseFromPageMenu(page, 'Group actions', 'Archive group');
    const dialog = archiveDialog(page, 'Evening algebra');
    await expect(dialog).toContainText('Nobody is notified.');
    const tomorrow = addDays(localDate(await control.now(), 'Europe/Moscow'), 1);

    await scheduleLessons(deployment, pavel, {
      group_id: groupId,
      title: 'Lesson Evening algebra',
      date: tomorrow,
      start: '18:00',
      duration_minutes: 60,
      weekdays: [isoWeekday(tomorrow)],
      count: 1,
    });

    await expect(dialog).toBeHidden();
    await expect(page.getByText('This group changed in the meantime. Its current state is shown below.')).toBeFocused();
    expect(archives()).toBe(0);
    expect(await cardState(deployment, pavel, anna.cardId)).toEqual({ state: 'active', groups: ['Evening algebra'] });
  });

  test('groups › an archive dialog closed because the group was archived elsewhere does not come back after Unarchive', async ({
    page,
    deployment,
    control,
  }) => {
    const { pavel, groupId } = await groupWithTwoFutureLessons(deployment, control.now);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await chooseFromPageMenu(page, 'Group actions', 'Archive group');
    const dialog = archiveDialog(page, 'Evening algebra');
    await expect(dialog).toBeVisible();
    await archiveGroup(deployment, pavel, groupId);
    await expect(dialog).toBeHidden();

    await chooseFromPageMenu(page, 'Group actions', 'Unarchive group');

    await expect(page.getByRole('status').filter({ hasText: 'The group is active again.' })).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('groups › a removal dialog closed because the member left elsewhere does not come back when the member returns', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const boris = await seedActiveStudent(deployment, pavel, 'Boris');
    const cleo = await seedActiveStudent(deployment, pavel, 'Cleo');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId, boris.cardId, cleo.cardId]);
    const token = await accessToken(deployment, pavel);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await expectRowsNamed(members(page, 'Students'), ['Anna', 'Boris', 'Cleo']);
    const dialog = await openRemoval(page, 'Boris', 'Evening algebra');
    await callApi(deployment, token, 'PATCH', `/groups/${groupId}`, { remove: [boris.cardId] });
    await endRelationship(deployment, pavel, anna.cardId);
    await expect(dialog).toBeHidden();
    await expectRowsNamed(members(page, 'Students'), ['Cleo']);
    await callApi(deployment, token, 'PATCH', `/groups/${groupId}`, { add: [boris.cardId] });

    await endRelationship(deployment, pavel, cleo.cardId);

    await expectRowsNamed(members(page, 'Students'), ['Boris']);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('groups › Add back after removing a member restores the membership and moves focus to the result', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const boris = await seedActiveStudent(deployment, pavel, 'Boris');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId, boris.cardId]);
    const channel = await channelOf(deployment, pavel, `/groups/${groupId}`);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    const groupMembers = members(page, 'Students');
    await expectRowsNamed(groupMembers, ['Anna', 'Boris']);
    await removeMember(page, 'Boris', 'Evening algebra');
    await expect(page.getByRole('button', { name: 'Add back' })).toBeFocused();
    const chatWhileRemoved = await callApi(
      deployment,
      await accessToken(deployment, boris.student),
      'GET',
      `/channels/${channel}`,
    );

    await page.getByRole('button', { name: 'Add back' }).click();

    await expect(
      page
        .getByRole('status')
        .filter({ hasText: 'Back in the group: Boris. They see its chat, including messages written meanwhile.' }),
    ).toBeFocused();
    await expectRowsNamed(groupMembers, ['Anna', 'Boris']);
    expect(await groupMemberNames(deployment, pavel, groupId)).toHaveLength(2);
    expect(chatWhileRemoved.status).toBe(404);
    expect(
      (await callApi(deployment, await accessToken(deployment, boris.student), 'GET', `/channels/${channel}`)).status,
    ).toBe(200);
  });

  test('groups › Add back for a student who no longer studies with the tutor says so and adds nobody', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const boris = await seedActiveStudent(deployment, pavel, 'Boris');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId, boris.cardId]);
    await signInThroughTheApi(page, pavel);
    diagnostics.expectFailure({ method: 'PATCH', path: `/api/v1/groups/${groupId}`, status: 409 });
    await page.goto(`/groups/${groupId}`);
    await removeMember(page, 'Boris', 'Evening algebra');
    const addBack = page.getByRole('button', { name: 'Add back' });
    await expect(addBack).toBeFocused();
    await endRelationship(deployment, pavel, boris.cardId);

    await addBack.press('Enter');

    await expect(page.getByRole('alert').filter({ hasText: 'Can’t add back: not an active student.' })).toBeVisible();
    await expect(addBack).toBeFocused();
    expect(await groupMemberNames(deployment, pavel, groupId)).toEqual(['Anna']);
  });

  test('groups › Add back to a group archived meanwhile says so and adds nobody', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const boris = await seedActiveStudent(deployment, pavel, 'Boris');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId, boris.cardId]);
    await signInThroughTheApi(page, pavel);
    diagnostics.expectFailure({ method: 'PATCH', path: `/api/v1/groups/${groupId}`, status: 409 });
    await page.goto(`/groups/${groupId}`);
    await removeMember(page, 'Boris', 'Evening algebra');
    const addBack = page.getByRole('button', { name: 'Add back' });
    await expect(addBack).toBeFocused();
    await archiveGroup(deployment, pavel, groupId);

    await addBack.press('Enter');

    await expect(page.getByRole('alert').filter({ hasText: 'Can’t add back: the group is archived.' })).toBeVisible();
    await expect(addBack).toBeFocused();
    expect(await groupMemberNames(deployment, pavel, groupId)).toEqual(['Anna']);
  });

  test('groups › archiving a group moves focus to the notice and takes no new students', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await expectRowsNamed(members(page, 'Students'), ['Anna']);

    await archiveThroughTheDialog(page, 'Evening algebra');

    await expect(page.getByRole('status').filter({ hasText: 'The group is archived.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
    await expect(page.getByRole('main').getByText('Archived', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add students' })).toHaveCount(0);
    await expect(page.getByText('An archived group takes no new students.')).toBeVisible();
    expect(await cardState(deployment, pavel, anna.cardId)).toEqual({ state: 'active', groups: [] });
  });

  test('groups › Undo after archiving a group with nothing to cancel restores it and moves focus to the result', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await archiveThroughTheDialog(page, 'Evening algebra');
    const undo = page.getByRole('button', { name: 'Undo' });
    await expect(undo).toBeFocused();

    await undo.click();

    await expect(
      page.getByRole('status').filter({
        hasText:
          'Group restored: issuing and chat are back. Lessons and series cancelled by archiving are not restored.',
      }),
    ).toBeFocused();
    await expect(page.getByRole('main').getByText('Archived', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add students' })).toBeVisible();
    expect(await cardState(deployment, pavel, anna.cardId)).toEqual({ state: 'active', groups: ['Evening algebra'] });
  });

  test('groups › archiving with future lessons asks first, with Cancel focused and the count of lessons it cancels', async ({
    page,
    deployment,
    control,
  }) => {
    const { pavel, groupId } = await groupWithTwoFutureLessons(deployment, control.now);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);

    await chooseFromPageMenu(page, 'Group actions', 'Archive group');

    const dialog = archiveDialog(page, 'Evening algebra');
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(dialog).toContainText(
      '2 future lessons will be cancelled, and any series of the group that has not ended ends.',
    );
    await expect(dialog).toContainText('Unarchiving the group restores neither lessons nor series.');
  });

  test('groups › dismissing the archive confirmation returns focus to the Group actions menu and archives nothing', async ({
    page,
    deployment,
    control,
  }) => {
    const { pavel, annaCard, groupId } = await groupWithTwoFutureLessons(deployment, control.now);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    const archive = pageMenuButton(page, 'Group actions');
    await chooseFromPageMenu(page, 'Group actions', 'Archive group');
    const dialog = archiveDialog(page, 'Evening algebra');

    await dialog.getByRole('button', { name: 'Cancel' }).click();

    await expect(dialog).toBeHidden();
    await expect(archive).toBeFocused();
    expect(await cardState(deployment, pavel, annaCard)).toEqual({ state: 'active', groups: ['Evening algebra'] });
  });

  test('groups › confirming the archive cancels the future lessons and moves focus to the notice', async ({
    page,
    deployment,
    control,
  }) => {
    const { pavel, groupId } = await groupWithTwoFutureLessons(deployment, control.now);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await chooseFromPageMenu(page, 'Group actions', 'Archive group');
    const dialog = archiveDialog(page, 'Evening algebra');

    await dialog.getByRole('button', { name: 'Archive group' }).click();

    await expect(
      page
        .getByRole('status')
        .filter({ hasText: 'The group is archived. Lessons and series cancelled by archiving are not restored.' }),
    ).toBeFocused();
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('main').getByText('No lessons scheduled.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Schedule a lesson' })).toHaveCount(0);
  });

  test('groups › a next lesson cancelled elsewhere while focused moves focus to the lesson that took its place', async ({
    page,
    deployment,
    control,
  }) => {
    const { pavel, lessonIds, lessons } = await groupPageWithLessons(page, deployment, control.now, ['10:00', '12:00']);
    await lessons.filter({ hasText: 'Lesson at 10:00' }).focus();

    await cancelThisLesson(deployment, pavel, lessonIds[0] ?? '');

    await expect(lessons).toHaveCount(1);
    await expect(lessons.filter({ hasText: 'Lesson at 12:00' })).toBeFocused();
  });

  test('groups › the last next lesson cancelled elsewhere while focused moves focus to the previous lesson', async ({
    page,
    deployment,
    control,
  }) => {
    const { pavel, lessonIds, lessons } = await groupPageWithLessons(page, deployment, control.now, ['10:00', '12:00']);
    await lessons.filter({ hasText: 'Lesson at 12:00' }).focus();

    await cancelThisLesson(deployment, pavel, lessonIds[1] ?? '');

    await expect(lessons).toHaveCount(1);
    await expect(lessons.filter({ hasText: 'Lesson at 10:00' })).toBeFocused();
  });

  test('groups › the only next lesson cancelled elsewhere while focused moves focus to the page heading', async ({
    page,
    deployment,
    control,
  }) => {
    const { pavel, lessonIds, lessons } = await groupPageWithLessons(page, deployment, control.now, ['10:00']);
    await lessons.first().focus();

    await cancelThisLesson(deployment, pavel, lessonIds[0] ?? '');

    await expect(page.getByRole('main').getByText('No lessons scheduled.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Evening algebra' })).toBeFocused();
  });

  test('groups › Schedule a lesson on the group page preselects the group and lists the new lesson', async ({
    page,
    deployment,
    control,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    const tomorrow = addDays(localDate(await control.now(), 'Europe/Moscow'), 1);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    const opener = page.getByRole('button', { name: 'Schedule a lesson' });
    await opener.click();
    await expect(page.getByRole('heading', { level: 1, name: 'New lesson' })).toBeFocused();
    const dialog = page.getByRole('main');
    await dialog.getByLabel('Date', { exact: true }).fill(tomorrow);
    await dialog.getByLabel('Start time').fill('18:00');

    await dialog.getByRole('button', { name: 'Create lesson', exact: true }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'New lesson' })).toBeHidden();
    await expect(opener).toBeFocused();
    const next = page.getByRole('list', { name: 'Next lessons', exact: true }).getByRole('listitem');
    await expect(next).toHaveCount(1);
    await expect(next).toContainText('18:00–19:00');
    await expect(next).toContainText('Lesson Evening algebra');
  });

  test('groups › New lesson for this group in the empty lessons list preselects the group and focuses the section heading once the lesson is listed', async ({
    page,
    deployment,
    control,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    const tomorrow = addDays(localDate(await control.now(), 'Europe/Moscow'), 1);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    const lessonsSection = page.getByRole('complementary', { name: 'Next lessons' });
    await expect(lessonsSection.getByText('No lessons scheduled.')).toBeVisible();
    await lessonsSection.getByRole('button', { name: 'New lesson for this group', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'New lesson' })).toBeFocused();
    const form = page.getByRole('main');
    await form.getByLabel('Date', { exact: true }).fill(tomorrow);
    await form.getByLabel('Start time').fill('18:00');

    await form.getByRole('button', { name: 'Create lesson', exact: true }).click();

    const next = page.getByRole('list', { name: 'Next lessons', exact: true }).getByRole('listitem');
    await expect(next).toHaveCount(1);
    await expect(next).toContainText('Lesson Evening algebra');
    await expect(lessonsSection.getByRole('button', { name: 'New lesson for this group' })).toHaveCount(0);
    await expect(lessonsSection.getByRole('heading', { level: 2, name: 'Next lessons' })).toBeFocused();
  });

  test('groups › unarchiving a group moves focus to the notice and lists the group on its cards again', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    await archiveGroup(deployment, pavel, groupId);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await expect(page.getByRole('main').getByText('Archived', { exact: true })).toBeVisible();

    await chooseFromPageMenu(page, 'Group actions', 'Unarchive group');

    const unarchived = page.getByRole('status').filter({ hasText: 'The group is active again.' });
    await expect(unarchived).toBeFocused();
    await expect(page.getByRole('main').getByText('Archived', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add students' })).toBeVisible();
    expect(await cardState(deployment, pavel, anna.cardId)).toEqual({ state: 'active', groups: ['Evening algebra'] });
  });

  test('groups › the Add students dialog of an unarchived group opens on its search with only the students outside it', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    await seedActiveStudent(deployment, pavel, 'Boris');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    await archiveGroup(deployment, pavel, groupId);
    await unarchiveGroup(deployment, pavel, groupId);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);

    await page.getByRole('button', { name: 'Add students' }).click();

    const dialog = page.getByRole('dialog', { name: 'Add students' });
    await expect(dialog.getByRole('searchbox', { name: 'Search students' })).toBeFocused();
    await expect(dialog.getByRole('checkbox')).toHaveCount(1);
    await expect(dialog.getByRole('checkbox', { name: 'Boris' })).toHaveCount(1);
  });

  test("groups › the Add students dialog's clear button empties the field, keeps focus in it and then hides", async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    await seedActiveStudent(deployment, pavel, 'Boris');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await page.getByRole('button', { name: 'Add students' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add students' });
    const field = dialog.getByRole('searchbox', { name: 'Search students' });
    await field.fill('Boris');

    await dialog.getByRole('button', { name: 'Clear the search', exact: true }).click();

    await expect(field).toHaveValue('');
    await expect(field).toBeFocused();
    await expect(dialog.getByRole('button', { name: 'Clear the search', exact: true })).toHaveCount(0);
  });

  test('groups › adding a student to an unarchived group closes the dialog and moves focus to the notice', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    await seedActiveStudent(deployment, pavel, 'Boris');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    await archiveGroup(deployment, pavel, groupId);
    await unarchiveGroup(deployment, pavel, groupId);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await page.getByRole('button', { name: 'Add students' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add students' });
    await dialog.getByRole('checkbox', { name: 'Boris' }).check();

    await dialog.getByRole('button', { name: 'Add', exact: true }).click();

    const added = page.getByRole('status').filter({ hasText: 'The students were added to the group.' });
    await expect(added).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expectRowsNamed(members(page, 'Students'), ['Anna', 'Boris']);
    expect((await groupMemberNames(deployment, pavel, groupId)).sort()).toEqual(['Anna', 'Boris']);
  });

  test('groups › renaming in the Name and colour dialog closes it onto a notice that takes focus', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await chooseFromPageMenu(page, 'Group actions', 'Name and colour…');
    const dialog = page.getByRole('dialog', { name: 'Name and colour' });
    const details = dialog.getByRole('form', { name: 'Name and colour' });
    await expect(details.getByLabel('Name', { exact: true })).toBeFocused();
    await details.getByLabel('Name', { exact: true }).fill('Morning algebra');
    await details.getByRole('radio', { name: 'Teal' }).check();

    await details.getByRole('button', { name: 'Save' }).click();

    await expect(dialog).toBeHidden();
    const saved = page.getByRole('status').filter({ hasText: 'Saved.' });
    await expect(saved).toHaveText('Saved.');
    await expect(saved).toBeFocused();
    await expect(page.getByRole('heading', { level: 1, name: 'Morning algebra' })).toBeVisible();
    expect(await cardState(deployment, pavel, anna.cardId)).toEqual({ state: 'active', groups: ['Morning algebra'] });
  });

  test('groups › a background refetch of a group changed meanwhile keeps the unsaved name and colour', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    await signInThroughTheApi(page, pavel);
    const traffic = trafficAfterReady(page, [`/api/v1/groups/${groupId}`]);
    await traffic.initialize();
    await page.goto(`/groups/${groupId}`);
    await expectRefetchedAfterTheSocketIsReady(traffic);
    await chooseFromPageMenu(page, 'Group actions', 'Name and colour…');
    const details = page
      .getByRole('dialog', { name: 'Name and colour' })
      .getByRole('form', { name: 'Name and colour' });
    await details.getByLabel('Name', { exact: true }).fill('Typed name');
    await details.getByRole('radio', { name: 'Purple' }).check();
    const renamed = await callApi(deployment, await accessToken(deployment, pavel), 'PATCH', `/groups/${groupId}`, {
      name: 'Morning algebra',
      colour: 'teal',
    });
    expect(renamed.status).toBe(200);

    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    });

    await expect(page.getByRole('heading', { level: 1, name: 'Morning algebra' })).toBeVisible();
    await expect(details.getByLabel('Name', { exact: true })).toHaveValue('Typed name');
    await expect(details.getByRole('radio', { name: 'Purple' })).toBeChecked();
    await expect(details.getByRole('radio', { name: 'Teal' })).not.toBeChecked();
  });

  test('groups › dismissing the Name and colour dialog returns focus to the Group actions menu and keeps the name', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await chooseFromPageMenu(page, 'Group actions', 'Name and colour…');
    const dialog = page.getByRole('dialog', { name: 'Name and colour' });
    await dialog.getByLabel('Name', { exact: true }).fill('Discarded name');

    await dialog.getByRole('button', { name: 'Cancel' }).click();

    await expect(dialog).toBeHidden();
    await expect(pageMenuButton(page, 'Group actions')).toBeFocused();
    await expect(page.getByRole('heading', { level: 1, name: 'Evening algebra' })).toBeVisible();
  });

  test('groups › at 1440 × 900 the members stand in the main column and the next lessons beside them', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    await signInThroughTheApi(page, pavel);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto(`/groups/${groupId}`);
    await expectRowsNamed(members(page, 'Students'), ['Anna']);

    const mainColumn = page.locator('[data-column="main"]');
    const sideColumn = page.getByRole('complementary', { name: 'Next lessons' });
    await expect(mainColumn.getByRole('heading', { level: 2, name: 'Students' })).toBeVisible();
    await expect(sideColumn.getByRole('heading', { level: 2, name: 'Next lessons' })).toBeVisible();
    await expect(sideColumn.getByRole('link', { name: 'Open the schedule' })).toBeVisible();
    const mainBox = await mainColumn.boundingBox();
    const sideBox = await sideColumn.boundingBox();
    expect(mainBox).not.toBeNull();
    expect(sideBox).not.toBeNull();
    if (mainBox !== null && sideBox !== null) {
      expect(Math.abs(sideBox.y - mainBox.y)).toBeLessThanOrEqual(1);
      expect(sideBox.x).toBeGreaterThanOrEqual(mainBox.x + mainBox.width);
    }
    await expect(page.locator('main header').getByRole('button', { name: 'Schedule a lesson' })).toBeVisible();
  });

  test('groups › adding to a group archived meanwhile closes the dialog and shows the current group', async ({
    socketSlots,
    page,
    deployment,
    diagnostics,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    await seedActiveStudent(deployment, pavel, 'Boris');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    diagnostics.expectFailure({ method: 'PATCH', path: `/api/v1/groups/${groupId}`, status: 409 });
    await socketSlots.keepPageSocketsOff(pavel);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await page.getByRole('button', { name: 'Add students' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add students' });
    await dialog.getByRole('checkbox', { name: 'Boris' }).check();
    const renamed = await callApi(deployment, await accessToken(deployment, pavel), 'PATCH', `/groups/${groupId}`, {
      name: 'Morning algebra',
      colour: 'teal',
    });
    expect(renamed.status).toBe(200);
    await archiveGroup(deployment, pavel, groupId);

    await dialog.getByRole('button', { name: 'Add', exact: true }).click();

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(
      page
        .getByRole('status')
        .filter({ hasText: 'This group changed in the meantime. Its current state is shown below.' }),
    ).toBeFocused();
    await expect(page.getByRole('main').getByText('Archived', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add students' })).toHaveCount(0);
    await chooseFromPageMenu(page, 'Group actions', 'Name and colour…');
    const details = page
      .getByRole('dialog', { name: 'Name and colour' })
      .getByRole('form', { name: 'Name and colour' });
    await expect(details.getByLabel('Name', { exact: true })).toHaveValue('Morning algebra');
    await expect(details.getByRole('radio', { name: 'Teal' })).toBeChecked();
    expect(await groupMemberNames(deployment, pavel, groupId)).toEqual(['Anna']);
  });

  test('groups › typing part of a name shows only the matching groups and keeps focus in the search field', async ({
    page,
    deployment,
  }) => {
    const field = await groupsWithAnArchivedOne(page, deployment);

    await field.pressSequentially('algebra');

    await expectRowsNamed(tableRows(page, 'Groups'), ['Evening algebra', 'Spring algebra']);
    await expect(field).toBeFocused();
  });

  test('groups › the search ignores case and finds an archived group with its Archived state', async ({
    page,
    deployment,
  }) => {
    const field = await groupsWithAnArchivedOne(page, deployment);

    await field.fill('SPRING');

    const rows = tableRows(page, 'Groups');
    await expectRowsNamed(rows, ['Spring algebra']);
    await expect(rows).toContainText('Archived');
  });

  test('groups › a search with no match shows No groups match with Reset', async ({ page, deployment }) => {
    const field = await groupsWithAnArchivedOne(page, deployment);

    await field.fill('geometry');

    await expect(page.getByRole('heading', { level: 2, name: 'No groups match', exact: true })).toBeVisible();
    await expect(page.getByText('Check the name or clear the search.', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reset', exact: true })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Groups', exact: true })).toHaveCount(0);
  });

  test('groups › Reset empties the field, shows every group and moves focus to the field', async ({
    page,
    deployment,
  }) => {
    const field = await groupsWithAnArchivedOne(page, deployment);
    await field.fill('geometry');
    const reset = page.getByRole('button', { name: 'Reset', exact: true });
    await reset.waitFor();

    await reset.click();

    await expect(field).toHaveValue('');
    await expectRowsNamed(tableRows(page, 'Groups'), searchedGroups);
    await expect(field).toBeFocused();
  });

  test('groups › the clear button empties the field, keeps focus in it and then hides', async ({
    page,
    deployment,
  }) => {
    const field = await groupsWithAnArchivedOne(page, deployment);
    await field.fill('spring');
    await tableRows(page, 'Groups').filter({ hasText: 'Morning grammar' }).waitFor({ state: 'detached' });

    await page.getByRole('button', { name: 'Clear the search', exact: true }).click();

    await expect(field).toHaveValue('');
    await expect(field).toBeFocused();
    await expect(page.getByRole('button', { name: 'Clear the search', exact: true })).toHaveCount(0);
    await expectRowsNamed(tableRows(page, 'Groups'), searchedGroups);
  });

  test('groups › the number of groups found is announced in the live region once typing stops', async ({
    page,
    deployment,
  }) => {
    const field = await groupsWithAnArchivedOne(page, deployment);

    await field.pressSequentially('algebra');

    await expect(page.getByRole('status').filter({ hasText: 'groups found' })).toHaveText('2 groups found');
  });

  test('groups › searching sends no request', async ({ page, deployment }) => {
    const field = await groupsWithAnArchivedOne(page, deployment);
    const groupListRequests = countRequests(page, 'GET', '/api/v1/groups');

    await field.pressSequentially('algebra');

    await expect(page.getByRole('status').filter({ hasText: 'groups found' })).toHaveText('2 groups found');
    expect(groupListRequests()).toBe(0);
  });

  test('groups › the search field is absent while the tutor has no groups', async ({ page, deployment }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    await signInThroughTheApi(page, pavel);

    await page.goto('/groups');

    await expect(page.getByRole('heading', { level: 2, name: 'No groups yet', exact: true })).toBeVisible();
    await expect(page.getByRole('search', { name: 'Search groups', exact: true })).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('searchbox')).toHaveCount(0);
  });
});

test.describe('in English, the student list', () => {
  test.use({ locale: 'en-GB', colorScheme: 'light' });

  test('students › the group filter lives in the address and lists only the group’s students', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    await seedActiveStudent(deployment, pavel, 'Boris');
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [anna.cardId]);
    await signInThroughTheApi(page, pavel);
    const traffic = trafficAfterReady(page, studentListQueryPaths);
    await page.goto('/students');
    await expectSettledAfterTheSocketIsReady(page, traffic);
    const rows = tableRows(page, 'Active');
    await expectRowsNamed(rows, ['Anna', 'Boris']);
    await page.getByLabel('Group', { exact: true }).selectOption({ label: 'Evening algebra' });
    await expect(page).toHaveURL(`/students?state=active&group=${groupId}`);
    await expectRowsNamed(rows, ['Anna']);

    await page.reload();

    await expectRowsNamed(rows, ['Anna']);
    await expect(page.getByLabel('Group', { exact: true })).toHaveValue(groupId);
  });
});

test.describe('in English, refusals', () => {
  test.use({ locale: 'en-GB', colorScheme: 'dark' });

  test('groups › a chosen student who stopped being active meanwhile leaves the choice and the dialog stays open', async ({
    socketSlots,
    page,
    deployment,
    diagnostics,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    await seedActiveStudent(deployment, pavel, 'Anna');
    const boris = await seedActiveStudent(deployment, pavel, 'Boris');
    diagnostics.expectFailure({ method: 'POST', path: '/api/v1/groups', status: 409 });
    await socketSlots.keepPageSocketsOff(pavel);
    await signInThroughTheApi(page, pavel);
    await page.goto('/groups');
    await page.getByRole('button', { name: 'New group' }).click();
    const dialog = page.getByRole('dialog', { name: 'New group' });
    await dialog.getByLabel('Name', { exact: true }).fill('Evening algebra');
    await dialog.getByRole('checkbox', { name: 'Anna' }).check();
    await dialog.getByRole('checkbox', { name: 'Boris' }).check();
    await endRelationship(deployment, pavel, boris.cardId);

    await dialog.getByRole('button', { name: 'Create group' }).click();

    const alert = dialog.getByRole('alert');
    await expect(alert).toHaveText(
      'Some of the chosen students no longer study with you, so they were taken off the choice. Check the choice and try again.',
    );
    await expect(alert).toBeFocused();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('checkbox', { name: 'Boris' })).toHaveCount(0);
    await expect(dialog.getByRole('checkbox', { name: 'Anna' })).toBeChecked();
    await expect(dialog.getByText('Chosen: 1 of 30')).toBeVisible();
  });

  test('groups › the group after the 200th is refused with the limit message', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    await seedEmptyGroups(deployment, pavel, 199);
    diagnostics.expectFailure({ method: 'POST', path: '/api/v1/groups', status: 422 });
    await signInThroughTheApi(page, pavel);
    await page.goto('/groups');
    await page.getByRole('button', { name: 'New group' }).click();
    const dialog = page.getByRole('dialog', { name: 'New group' });
    await dialog.getByLabel('Name', { exact: true }).fill('One too many');
    await createGroup(deployment, pavel, 'The 200th group', []);

    await dialog.getByRole('button', { name: 'Create group' }).click();

    const alert = dialog.getByRole('alert');
    await expect(alert).toHaveText('You have reached the limit of 200 groups, archived groups included.');
    await expect(alert).toBeFocused();
    await expect(dialog).toBeVisible();
  });

  test('students › an unknown group in the filter is not available', async ({ page, deployment, diagnostics }) => {
    const olga = await seedVerifiedUser(deployment, 'Olga', 'en');
    diagnostics.expectFailure({
      method: 'GET',
      path: `/api/v1/students?state=active&summary=1&group=${unknownGroupId}`,
      status: 404,
    });
    await signInThroughTheApi(page, olga);

    await page.goto(`/students?group=${unknownGroupId}`);

    await expect(page.getByText('This group is not available.')).toBeVisible();
    await expect(page.getByRole('main').getByRole('link', { name: 'All groups' })).toBeVisible();
  });

  test('groups › an unknown group is not found', async ({ page, deployment, diagnostics }) => {
    const olga = await seedVerifiedUser(deployment, 'Olga', 'en');
    diagnostics.expectFailure({ method: 'GET', path: `/api/v1/groups/${unknownGroupId}`, status: 404 });
    await signInThroughTheApi(page, olga);

    await page.goto(`/groups/${unknownGroupId}`);

    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  });
});

test.describe('in English, one tutor with 31 active students shared by the tests below', () => {
  test.describe.configure({ mode: 'default' });
  test.use({ locale: 'en-GB', colorScheme: 'dark' });

  test('groups › show more in the member choice moves focus to the first new student', async ({
    page,
    studentsOfPavel: { pavel },
  }) => {
    await signInThroughTheApi(page, pavel);
    await page.goto('/groups');
    await page.getByRole('button', { name: 'New group' }).click();
    const choices = page.getByRole('dialog', { name: 'New group' }).getByRole('checkbox');
    await expect(choices).toHaveCount(30);

    await page.getByRole('dialog', { name: 'New group' }).getByRole('button', { name: 'Show more' }).click();

    await expect(choices).toHaveCount(31);
    await expect(choices.nth(30)).toBeFocused();
  });

  test('groups › show more that adds no visible student moves focus to the last student shown', async ({
    page,
    deployment,
    studentsOfPavel: { pavel, cardIds },
  }) => {
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [
      await cardBeyondTheFirstPage(deployment, pavel, cardIds),
    ]);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await page.getByRole('button', { name: 'Add students' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add students' });
    const choices = dialog.getByRole('checkbox');
    await expect(choices).toHaveCount(30);

    await dialog.getByRole('button', { name: 'Show more' }).press('Enter');

    await expect(dialog.getByRole('button', { name: 'Show more' })).toHaveCount(0);
    await expect(choices).toHaveCount(30);
    await expect(choices.nth(29)).toBeFocused();
  });

  test('groups › adding to a group that filled up meanwhile says that a group holds at most 30 students', async ({
    socketSlots,
    page,
    deployment,
    diagnostics,
    studentsOfPavel: { pavel, cardIds },
  }) => {
    const beyond = await cardBeyondTheFirstPage(deployment, pavel, cardIds);
    const [chosen = '', meanwhile = '', ...others] = cardIds.filter((id) => id !== beyond);
    const groupId = await createGroup(deployment, pavel, 'Evening algebra', [beyond, ...others]);
    diagnostics.expectFailure({ method: 'PATCH', path: `/api/v1/groups/${groupId}`, status: 422 });
    await socketSlots.keepPageSocketsOff(pavel);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/groups/${groupId}`);
    await page.getByRole('button', { name: 'Add students' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add students' });
    await dialog.getByRole('checkbox', { name: studentName(cardIds, chosen), exact: true }).check();
    await addToGroup(deployment, pavel, groupId, [meanwhile]);

    await dialog.getByRole('button', { name: 'Add', exact: true }).click();

    const alert = dialog.getByRole('alert');
    await expect(alert).toHaveText('A group holds at most 30 students.');
    await expect(alert).toBeFocused();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Chosen: 0 of 0')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Add', exact: true })).toHaveAttribute('aria-disabled', 'true');
    expect(await groupMemberNames(deployment, pavel, groupId)).toHaveLength(30);
  });
});

test.describe('in English, the colour swatches', () => {
  test.use({ locale: 'en-GB', viewport: { width: 1280, height: 800 }, colorScheme: 'light' });

  async function openNewGroup(page: Page, deployment: Deployment): Promise<Locator> {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    await createGroup(deployment, pavel, 'First group', []);
    await signInThroughTheApi(page, pavel);
    await page.goto('/groups');
    await page.locator('main header').getByRole('button', { name: 'New group' }).click();
    const dialog = page.getByRole('dialog', { name: 'New group' });
    await expect(dialog.getByLabel('Name')).toBeFocused();
    return dialog.getByRole('group', { name: 'Colour' });
  }

  test('the arrow keys move the chosen colour like native radios', async ({ page, deployment }) => {
    const colours = await openNewGroup(page, deployment);
    const first = colours.getByRole('radio').first();
    await first.focus();
    await page.keyboard.press('Space');

    await page.keyboard.press('ArrowRight');

    await expect(colours.getByRole('radio').nth(1)).toBeChecked();
    await expect(colours.getByRole('radio').nth(1)).toBeFocused();
    await expect(first).not.toBeChecked();
  });

  test('only the chosen swatch shows its check mark', async ({ page, deployment }) => {
    const colours = await openNewGroup(page, deployment);

    await colours.getByRole('radio', { name: 'Pink' }).check();

    await expect(colours.locator('[data-swatch="rust"] [data-swatch-check]')).toBeVisible();
    await expect(colours.locator('[data-swatch-check]').filter({ visible: true })).toHaveCount(1);
    await expect(colours.locator('[data-swatch="rust"]')).toHaveAttribute('title', 'Pink');
  });

  test('the colour swatches are at least 44 px on a coarse pointer @coarse-pointer', async ({
    observedBrowser: browser,
    deployment,
    diagnostics,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    await createGroup(deployment, pavel, 'First group', []);
    const context = await browser.newContext({
      baseURL: deployment.origin,
      ignoreHTTPSErrors: true,
      locale: 'en-GB',
      viewport: { width: 1280, height: 800 },
      hasTouch: true,
      isMobile: true,
    });
    try {
      const touchPage = await context.newPage();
      await diagnostics.watch(touchPage);
      await signInThroughTheApi(touchPage, pavel);
      await touchPage.goto('/groups');
      await touchPage.locator('main header').getByRole('button', { name: 'New group' }).click();
      const swatches = touchPage.getByRole('dialog', { name: 'New group' }).locator('[data-swatch]');
      await swatches.first().waitFor();

      const sizes = await swatches.evaluateAll((labels) =>
        labels.map((label) => {
          const box = label.getBoundingClientRect();
          return Math.min(box.width, box.height);
        }),
      );

      expect(sizes).toHaveLength(8);
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44);
    } finally {
      await diagnostics.closeContext(context);
    }
  });
});
