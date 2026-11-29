import type { Locator, Page } from '@playwright/test';

import { expect } from './fixtures.ts';

interface ProbeWindow {
  focusProbe?: string[];
}

export async function installFocusProbe(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const events: string[] = [];
    (globalThis as ProbeWindow).focusProbe = events;
    const startedAt = performance.now();
    const describe = (target: EventTarget | null): string => {
      if (!(target instanceof Element)) return target === null ? 'null' : 'non-element';
      const role = target.getAttribute('role');
      const row = target.hasAttribute('data-row') ? '[data-row]' : '';
      const label = (target.getAttribute('aria-label') ?? target.textContent ?? '').trim().slice(0, 40);
      return `${target.tagName.toLowerCase()}${row}${role === null ? '' : `[role=${role}]`} "${label}"`;
    };
    const note = (line: string): void => {
      if (events.length < 4000) events.push(`${String(Math.round(performance.now() - startedAt))} ${line}`);
    };
    document.addEventListener('focusin', (event) => note(`focusin ${describe(event.target)}`), true);
    document.addEventListener('focusout', (event) => note(`focusout ${describe(event.target)}`), true);
    document.addEventListener('close', (event) => note(`close event ${describe(event.target)}`), true);
    document.addEventListener('cancel', (event) => note(`cancel event ${describe(event.target)}`), true);
    const watchDialogs = (): void => {
      new MutationObserver((records) => {
        for (const record of records) {
          if (record.type === 'attributes' && record.target instanceof HTMLDialogElement) {
            note(`dialog open=${String(record.target.open)} active=${describe(document.activeElement)}`);
          }
          if (
            record.type === 'attributes' &&
            record.attributeName === 'aria-disabled' &&
            record.target instanceof Element
          ) {
            note(`aria-disabled=${String(record.target.getAttribute('aria-disabled'))} ${describe(record.target)}`);
          }
          for (const removed of record.removedNodes) {
            if (removed instanceof Element && removed.matches('[data-row], [role=status], ul, li')) {
              note(`removed ${describe(removed)} active=${describe(document.activeElement)}`);
            }
          }
          for (const added of record.addedNodes) {
            if (added instanceof Element && added.matches('[role=status], ul')) {
              note(`added ${describe(added)} active=${describe(document.activeElement)}`);
            }
          }
        }
      }).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['open', 'aria-disabled'],
        subtree: true,
        childList: true,
      });
    };
    if (document.documentElement === null) {
      document.addEventListener('DOMContentLoaded', watchDialogs);
    } else {
      watchDialogs();
    }
  });
}

export async function expectFocusedWithProbe(page: Page, target: Locator, what: string): Promise<void> {
  try {
    await expect(target).toBeFocused();
  } catch (failure) {
    const report = await page.evaluate(() => {
      const active = document.activeElement;
      const description =
        active === null
          ? 'null'
          : `${active.tagName.toLowerCase()} "${(active.getAttribute('aria-label') ?? active.textContent ?? '').trim().slice(0, 40)}"`;
      return { active: description, events: ((globalThis as ProbeWindow).focusProbe ?? []).slice(-80) };
    });
    throw new Error(`${what} is not focused: ${JSON.stringify(report)}`, { cause: failure });
  }
}
