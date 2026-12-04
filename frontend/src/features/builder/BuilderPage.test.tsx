import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import { SchedulerContext } from '../../app/clock.ts';
import { MediaQueriesContext, fixedMediaQueries } from '../../app/context.ts';
import { ApiClientContext, createApiClient } from '../../lib/api/client.ts';
import { FakeAuthServer, type ManualScheduler, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import type { components } from '../../lib/api/schema.ts';
import { Session, SessionContext } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { BuilderPage } from './BuilderPage.tsx';

afterEach(() => {
  cleanup();
});

const origin = 'https://ovc.example';
const tutorEmail = 'maria@example.org';
const password = 'a long password';
const templateId = '00000000-0000-4000-8000-000000000100';
const blockType = 'application/x-ovc-block';

function instructions(count: number): components['schemas']['TemplateBlock'][] {
  return Array.from({ length: count }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    type: 'instruction' as const,
    text: `Step ${String(index + 1)}`,
  }));
}

async function showBuilder(blockCount: number): Promise<ManualScheduler> {
  const server = new FakeAuthServer();
  server.addAccount({ id: 'tutor-1', name: 'Maria', email: tutorEmail, password });
  server.addTemplate(tutorEmail, {
    id: templateId,
    title: 'Past simple',
    folder_id: null,
    blocks: instructions(blockCount),
    version: 1,
    ready: true,
    problems: [],
    question_count: 0,
    max_points: 0,
    created_at: '2026-11-01T10:00:00Z',
    updated_at: '2026-11-01T10:00:00Z',
  });
  const session = new Session({
    origin,
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler: manualScheduler(),
  });
  await session.signIn(tutorEmail, password);
  const scheduler = manualScheduler();
  const i18n = await createI18n('en');
  const router = createMemoryRouter(
    [
      {
        path: '/library/templates/:templateId',
        element: (
          <main>
            <BuilderPage />
          </main>
        ),
      },
    ],
    { initialEntries: [`/library/templates/${templateId}`] },
  );
  render(
    <SchedulerContext value={scheduler}>
      <MediaQueriesContext value={fixedMediaQueries([])}>
        <SessionContext value={session}>
          <ApiClientContext value={createApiClient(origin, session.authorizedFetch)}>
            <QueryClientProvider client={new QueryClient()}>
              <I18nextProvider i18n={i18n}>
                <RouterProvider router={router} />
              </I18nextProvider>
            </QueryClientProvider>
          </ApiClientContext>
        </SessionContext>
      </MediaQueriesContext>
    </SchedulerContext>,
  );
  await screen.findAllByRole('textbox', { name: 'Text' });
  return scheduler;
}

function blockTexts(): string[] {
  return screen
    .getAllByRole('textbox', { name: 'Text' })
    .flatMap((field) => (field instanceof HTMLTextAreaElement ? [field.value] : []));
}

function blockSection(position: number): HTMLElement {
  const heading = screen.getByRole('heading', { level: 2, name: `${String(position)}. Instruction` });
  const section = heading.closest('section');
  if (section === null) {
    throw new Error(`block ${String(position)} has no section`);
  }
  return section;
}

function dragHandleOf(position: number): HTMLElement {
  const handle = blockSection(position).querySelector<HTMLElement>('[data-drag-handle]');
  if (handle === null) {
    throw new Error(`block ${String(position)} has no drag handle`);
  }
  return handle;
}

function blockDrag(): { readonly types: string[]; effectAllowed: string; setData: (type: string) => void } {
  const types: string[] = [];
  return {
    types,
    effectAllowed: 'none',
    setData: (type: string): void => {
      types.push(type);
    },
  };
}

describe('the builder page', () => {
  test('at 100 blocks a press on a type in the add bar inserts nothing', async () => {
    await showBuilder(100);
    const instruction = within(screen.getByRole('region', { name: 'Add block' })).getByRole('button', {
      name: 'Instruction',
    });

    fireEvent.click(instruction);

    expect(instruction.getAttribute('aria-disabled')).toBe('true');
    expect(blockTexts()).toHaveLength(100);
  });

  test('a cancelled block drag followed by a drop of outside text moves no block and saves nothing', async () => {
    const scheduler = await showBuilder(3);
    fireEvent.dragStart(dragHandleOf(1), { dataTransfer: blockDrag() });
    fireEvent.dragEnd(dragHandleOf(1));
    const pendingBefore = scheduler.pendingDelays();

    const dropped = fireEvent.drop(blockSection(3), { dataTransfer: { types: ['text/plain'] } });

    expect(dropped).toBe(true);
    expect(blockTexts()).toEqual(['Step 1', 'Step 2', 'Step 3']);
    expect(scheduler.pendingDelays()).toEqual(pendingBefore);
  });

  test('a block drag ended without a drop is forgotten by a later drop of block data', async () => {
    await showBuilder(3);
    fireEvent.dragStart(dragHandleOf(1), { dataTransfer: blockDrag() });
    fireEvent.dragEnd(dragHandleOf(1));

    fireEvent.drop(blockSection(3), { dataTransfer: { types: [blockType] } });

    expect(blockTexts()).toEqual(['Step 1', 'Step 2', 'Step 3']);
  });

  test('a drag of outside text over a block is left to the browser', async () => {
    await showBuilder(3);

    const draggedOver = fireEvent.dragOver(blockSection(2), { dataTransfer: { types: ['text/plain'] } });

    expect(draggedOver).toBe(true);
  });

  test('a drag of block data over a block is taken as a move', async () => {
    await showBuilder(3);
    const transfer = { types: [blockType], dropEffect: 'none' };

    const draggedOver = fireEvent.dragOver(blockSection(2), { dataTransfer: transfer });

    expect(draggedOver).toBe(false);
    expect(transfer.dropEffect).toBe('move');
  });

  test('a block dragged onto another block moves there', async () => {
    await showBuilder(3);
    const drag = blockDrag();
    fireEvent.dragStart(dragHandleOf(1), { dataTransfer: drag });

    const dropped = fireEvent.drop(blockSection(3), { dataTransfer: { types: [blockType] } });

    expect(dropped).toBe(false);
    expect(drag.types).toEqual([blockType]);
    expect(blockTexts()).toEqual(['Step 2', 'Step 3', 'Step 1']);
  });

  test('a text dropped into a block field is not prevented', async () => {
    await showBuilder(3);
    const field = screen.getAllByRole('textbox', { name: 'Text' })[1];
    if (field === undefined) {
      throw new Error('the second block has no text field');
    }

    const dropped = fireEvent.drop(field, { dataTransfer: { types: ['text/plain'] } });

    expect(dropped).toBe(true);
    expect(blockTexts()).toEqual(['Step 1', 'Step 2', 'Step 3']);
  });
});
