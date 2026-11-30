import type { Page } from '@playwright/test';

import { redactPath } from './diagnostic-redaction.ts';

export interface BuilderRecord {
  readonly report: () => string;
}

export async function installBuilderRecord(page: Page): Promise<BuilderRecord> {
  const startedAt = Date.now();
  const events: string[] = [];
  const note = (line: string): void => {
    if (events.length < 400) events.push(`${String(Date.now() - startedAt)} ${line}`);
  };
  await page.exposeBinding('builderRecordEvent', (_source, line: unknown) => {
    note(typeof line === 'string' ? line.slice(0, 160) : 'unreadable');
  });
  await page.addInitScript(() => {
    const bindings = globalThis as unknown as { builderRecordEvent: (line: string) => void };
    const report = (line: string): void => {
      bindings.builderRecordEvent(line);
    };
    const describe = (element: Element | null): string => {
      if (element === null) return 'none';
      const label = element.getAttribute('aria-label') ?? '';
      const expanded = element.getAttribute('aria-expanded');
      const role = element.getAttribute('role') ?? '';
      const text = element instanceof HTMLButtonElement ? element.textContent.trim().slice(0, 32) : '';
      return `${element.tagName.toLowerCase()}${role === '' ? '' : `#${role}`}[${label}]${expanded === null ? '' : `(expanded=${expanded})`}{${text}}`;
    };
    document.addEventListener(
      'click',
      (event) => {
        const target = event.target instanceof Element ? event.target : null;
        const control = target?.closest('button, a, input, [role="menuitem"]') ?? target;
        const input = control instanceof HTMLInputElement ? ` checked=${String(control.checked)}` : '';
        report(`click ${describe(control)}${input}`);
      },
      true,
    );
    document.addEventListener(
      'change',
      (event) => {
        const target = event.target instanceof HTMLInputElement ? event.target : null;
        if (target !== null && (target.type === 'radio' || target.type === 'checkbox')) {
          report(`change ${describe(target)} checked=${String(target.checked)}`);
        }
      },
      true,
    );
    new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.target instanceof Element && mutation.target.closest('main') !== null) {
          report(`expanded ${describe(mutation.target)}`);
        }
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['aria-expanded'] });
  });
  page.on('request', (request) => {
    const address = new URL(request.url());
    if (address.pathname.startsWith('/api/v1/library/templates') && request.method() !== 'GET') {
      note(`request ${request.method()} ${redactPath(address.pathname)}`);
    }
  });
  page.on('response', (response) => {
    const address = new URL(response.url());
    if (address.pathname.startsWith('/api/v1/library/templates')) {
      note(`answer ${String(response.status())} ${response.request().method()} ${redactPath(address.pathname)}`);
    }
  });
  return { report: () => JSON.stringify(events) };
}
