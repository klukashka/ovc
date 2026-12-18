import { cleanup, render } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, test } from 'vitest';

import { createI18n } from '../../lib/i18n/i18n.ts';
import { legalDocumentNames, legalLanguages } from '../../legal/document.ts';
import { registrationVersions } from '../../legal/registration.ts';
import { legalDocument, LegalText, OperatorContact } from './LegalPage.tsx';

const allowedElements: ReadonlySet<string> = new Set(['DIV', 'P', 'STRONG', 'EM', 'CODE', 'UL', 'OL', 'LI', 'A', 'BR']);

afterEach(() => {
  cleanup();
});

describe('the legal texts', () => {
  test('render only the restricted renderer’s elements and https links, in both languages', async () => {
    const shown: { readonly tags: string[]; readonly hrefs: string[]; readonly paragraphs: number }[] = [];

    for (const language of legalLanguages) {
      const i18n = await createI18n(language);
      for (const name of legalDocumentNames) {
        const { container } = render(
          <I18nextProvider i18n={i18n}>
            <LegalText name={name} />
          </I18nextProvider>,
        );
        const elements = [...container.querySelectorAll('*')];
        shown.push({
          tags: elements.map((element) => element.tagName),
          hrefs: elements.flatMap((element) => (element instanceof HTMLAnchorElement ? [element.href] : [])),
          paragraphs: container.querySelectorAll('p').length,
        });
        cleanup();
      }
    }

    expect(shown).toHaveLength(6);
    expect(shown.flatMap((text) => text.tags).filter((tag) => !allowedElements.has(tag))).toEqual([]);
    expect(shown.flatMap((text) => text.hrefs).filter((href) => !href.startsWith('https:'))).toEqual([]);
    expect(shown.every((text) => text.paragraphs > 3)).toBe(true);
  });
});

test('operator details stay plain text and incomplete profiles disclose nothing', async () => {
  const i18n = await createI18n('ru');
  const data = {
    name: '<em>Example</em>',
    email: 'contact@example.test',
    address: '**Street**',
    cloud: 'Test Cloud',
    mail: 'Test Mail',
  };

  const visible = render(
    <I18nextProvider i18n={i18n}>
      <OperatorContact data={data} />
    </I18nextProvider>,
  );
  const hidden = render(
    <I18nextProvider i18n={i18n}>
      <OperatorContact data={{ ...data, address: '' }} />
    </I18nextProvider>,
  );

  expect(visible.container.textContent).toContain(data.name);
  expect(visible.container.textContent).toContain(data.cloud);
  expect(visible.container.textContent).toContain(data.mail);
  expect(visible.container.textContent).toContain(data.address);
  expect(visible.container.querySelector('em')).toBeNull();
  expect(hidden.container.textContent).not.toContain(data.email);
  expect(hidden.container.querySelector('[role="status"]')).not.toBeNull();
});

test('both languages send the displayed versions when creating accounts', () => {
  for (const lang of legalLanguages) {
    expect(legalDocument(lang, 'terms').metadata.version).toBe(registrationVersions.terms_version);
    expect(legalDocument(lang, 'consent').metadata.version).toBe(registrationVersions.consent_version);
  }
});

test('the six beta documents carry the reviewed edition and no draft notices', () => {
  for (const language of legalLanguages) {
    for (const name of legalDocumentNames) {
      const { metadata, body } = legalDocument(language, name);
      expect(metadata.status).toBe('reviewed');
      expect(metadata.reviewed).toBe('2026-12-18');
      expect(metadata.version).toBe('2026-12-18.2');
      expect(new Set(metadata.reviews).size).toBe(3);
      expect(body).not.toMatch(/Черновик|Draft\.|Not in force|Текст для проверки/iu);
    }
  }
});
