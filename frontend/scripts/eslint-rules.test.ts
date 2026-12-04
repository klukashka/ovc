import { ESLint } from 'eslint';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';

const frontendRoot = resolve(import.meta.dirname, '..');
const fixturePath = resolve(frontendRoot, 'src/lib/preferences/store.ts');
const componentPath = resolve(frontendRoot, 'src/routes/NotFoundPage.tsx');

const eslint = new ESLint({ cwd: frontendRoot, flags: ['unstable_native_nodejs_ts_config'] });

interface CaptureLintCase {
  readonly name: string;
  readonly source: string;
  readonly rule: string;
}

const captureLintCases: CaptureLintCase[] = [
  'RTCPeerConnection',
  'webkitRTCPeerConnection',
  'MediaRecorder',
  'ImageCapture',
].flatMap((name): CaptureLintCase[] => [
  { name, source: `export const value = ${name};`, rule: 'no-restricted-globals' },
  ...['window', 'globalThis', 'self'].flatMap((object): CaptureLintCase[] => [
    { name: `${object}.${name}`, source: `export const value = ${object}.${name};`, rule: 'no-restricted-properties' },
    {
      name: `${object} computed ${name}`,
      source: `export const value = ${object}['${name}'];`,
      rule: 'no-restricted-syntax',
    },
    {
      name: `${object} template ${name}`,
      source: `export const value = ${object}[\`${name}\`];`,
      rule: 'no-restricted-syntax',
    },
  ]),
]);

beforeAll(async (): Promise<void> => {
  await eslint.lintText('export const warm = 1;\n', { filePath: componentPath });
  await eslint.lintText('export const warm = 1;\n', { filePath: resolve(frontendRoot, 'e2e/schedule.spec.ts') });
});

describe('local capture restrictions', (): void => {
  test.each(captureLintCases)('refuses $name', async ({ source, rule }): Promise<void> => {
    const path = componentPath;

    const found = await ruleIds(source, path);

    expect(found).toContain(rule);
  });

  test.each(
    ['getDisplayMedia', 'captureStream', 'getUserMedia', 'enumerateDevices'].flatMap((name): CaptureLintCase[] =>
      ['navigator.mediaDevices', 'window', 'globalThis', 'self'].flatMap((object): CaptureLintCase[] => [
        {
          name: `${object}.${name}`,
          source: `export const value = ${object}.${name};`,
          rule: 'no-restricted-properties',
        },
        {
          name: `${object} computed ${name}`,
          source: `export const value = ${object}['${name}'];`,
          rule: 'no-restricted-syntax',
        },
        {
          name: `${object} template ${name}`,
          source: `export const value = ${object}[\`${name}\`];`,
          rule: 'no-restricted-syntax',
        },
      ]),
    ),
  )('refuses $name', async ({ source, rule }): Promise<void> => {
    const path = componentPath;

    const found = await ruleIds(source, path);

    expect(found).toContain(rule);
  });

  test('getUserMedia is refused outside mediaCapture.ts', async (): Promise<void> => {
    const source = 'export const capture = navigator.mediaDevices.getUserMedia({ video: true });';

    const found = await ruleIds(source, componentPath);

    expect(found).toContain('no-restricted-properties');
  });

  test('getUserMedia is allowed in mediaCapture.ts', async (): Promise<void> => {
    const source = 'export const capture = navigator.mediaDevices.getUserMedia({ video: true });';

    const found = await ruleIds(source, resolve(frontendRoot, 'src/features/schedule/mediaCapture.ts'));

    expect(found).toEqual([]);
  });

  test.each([
    ['another end-to-end spec cannot import synthetic-media', 'e2e/schedule.spec.ts'],
    ['the language spec cannot import synthetic-media', 'e2e/language.spec.ts'],
  ])('%s', async (_name, path): Promise<void> => {
    const source = "import { test } from './synthetic-media.ts'; export const suite = test;";

    const found = await ruleIds(source, resolve(frontendRoot, path));

    expect(found).toContain('no-restricted-imports');
  });

  test.each([
    "'--use-fake-device-for-media-stream'",
    "'media.navigator.streams.fake'",
    '`--use-fake-ui-for-media-stream`',
    '`media.navigator.permission.disabled`',
  ])('a fake media option outside the fixture is refused: %s', async (literal): Promise<void> => {
    const source = `export const option = ${literal};`;

    const found = await ruleIds(source, resolve(frontendRoot, 'e2e/lesson-lobby.spec.ts'));

    expect(found).toContain('no-restricted-syntax');
  });

  test.each(
    ['RTCPeerConnection', 'webkitRTCPeerConnection', 'MediaRecorder', 'ImageCapture'].flatMap(
      (name): CaptureLintCase[] => [
        {
          name: `an alias of window with ${name}`,
          source: `const view = window;\nexport const value = view.${name};`,
          rule: 'no-restricted-properties',
        },
        {
          name: `document.defaultView with ${name}`,
          source: `export const value = document.defaultView?.${name};`,
          rule: 'no-restricted-properties',
        },
        {
          name: `window.top with ${name}`,
          source: `export const value = window.top?.${name};`,
          rule: 'no-restricted-properties',
        },
      ],
    ),
  )('refuses $name', async ({ source, rule }): Promise<void> => {
    const path = componentPath;

    const found = await ruleIds(source, path);

    expect(found).toContain(rule);
  });

  test.each([
    ['playwright.config.ts', "'--use-fake-device-for-media-stream'"],
    ['playwright.config.ts', "'--use-file-for-fake-video-capture'"],
    ['playwright.config.ts', "'--auto-accept-camera-and-microphone-capture'"],
    ['playwright.config.ts', "'permissions.default.camera'"],
    ['scripts/check-comments.ts', "'media.navigator.streams.fake'"],
    ['src/routes/NotFoundPage.tsx', '`--use-fake-ui-for-media-stream`'],
    ['src/features/schedule/LessonLobby.test.tsx', "'permissions.default.microphone'"],
    ['e2e/schedule.spec.ts', "'--auto-accept-camera-and-microphone-capture'"],
  ])('a fake media option in %s is refused: %s', async (path, literal): Promise<void> => {
    const source = `export const option = ${literal};`;

    const found = await ruleIds(source, resolve(frontendRoot, path));

    expect(found).toContain('no-restricted-syntax');
  });

  test.each(['playwright.config.ts', 'e2e/schedule.spec.ts', 'e2e/language.spec.ts'])(
    'a browser channel in %s is refused',
    async (path): Promise<void> => {
      const source = "export const options = { channel: 'chromium' };";

      const found = await ruleIds(source, resolve(frontendRoot, path));

      expect(found).toContain('no-restricted-syntax');
    },
  );

  test('a browser channel is allowed in the synthetic media fixture', async (): Promise<void> => {
    const source = "export const options = { channel: 'chromium' };";

    const found = await ruleIds(source, resolve(frontendRoot, 'e2e/synthetic-media.ts'));

    expect(found).not.toContain('no-restricted-syntax');
  });

  test.each(['e2e/synthetic-media.ts', 'eslint.config.ts'])(
    'a fake media option is allowed in %s',
    async (path): Promise<void> => {
      const source = "export const option = '--use-fake-device-for-media-stream';";

      const found = await ruleIds(source, resolve(frontendRoot, path));

      expect(found).not.toContain('no-restricted-syntax');
    },
  );

  test('another component test cannot import the controlled capture', async (): Promise<void> => {
    const source =
      "import { ControlledCapture } from './fakeMediaCapture.ts';\nexport const capture = new ControlledCapture();";

    const found = await ruleIds(source, resolve(frontendRoot, 'src/features/schedule/LessonRoom.test.tsx'));

    expect(found).toContain('no-restricted-imports');
  });

  test.each([
    ['a non-test helper', 'src/lib/api/fakeTransport.ts', './fakeMediaCapture.ts'],
    ['the controlled capture module itself', 'src/features/schedule/fakeMediaCapture.ts', './fakeMediaCapture.ts'],
    ['an end-to-end spec', 'e2e/schedule.spec.ts', '../src/features/schedule/fakeMediaCapture.ts'],
    ['a lesson-lobby end-to-end spec', 'e2e/lesson-lobby.spec.ts', '../src/features/schedule/fakeMediaCapture.ts'],
    ['a script', 'scripts/check-tailwind-classes.ts', '../src/features/schedule/fakeMediaCapture.ts'],
  ])('%s cannot import the controlled capture', async (_name, path, specifier): Promise<void> => {
    const source = `import { ControlledCapture } from '${specifier}';\nexport const capture = new ControlledCapture();`;

    const found = await messageTexts(source, resolve(frontendRoot, path));

    expect(found).toContainEqual(expect.stringContaining('confines the controlled capture'));
  });

  test('a non-test helper cannot import the controlled capture dynamically', async (): Promise<void> => {
    const source = "export const capture = await import('../../features/schedule/fakeMediaCapture.ts');\n";

    const found = await messageTexts(source, resolve(frontendRoot, 'src/lib/api/fakeTransport.ts'));

    expect(found).toContainEqual(expect.stringContaining('confines the controlled capture'));
  });

  test.each(['src/features/schedule/LessonLobby.test.tsx', 'src/features/schedule/mediaPreview.test.ts'])(
    'the controlled capture may be imported in %s',
    async (path): Promise<void> => {
      const source =
        "import { ControlledCapture } from './fakeMediaCapture.ts';\nexport const capture = new ControlledCapture();";

      const found = await ruleIds(source, resolve(frontendRoot, path));

      expect(found).not.toContain('no-restricted-imports');
    },
  );
});

async function ruleIds(source: string, filePath: string = fixturePath): Promise<string[]> {
  const [result] = await eslint.lintText(source, { filePath });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'fatal');
}

async function messageTexts(source: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(source, { filePath });
  return (result?.messages ?? []).map((message) => message.message);
}

describe('frontend lint configuration', () => {
  test.each([
    ['importing vi', "import { vi } from 'vitest';\nexport const tools = vi;\n", 'no-restricted-imports'],
    [
      'importing vitest under its other name',
      "import { vitest } from 'vitest';\nexport const tools = vitest;\n",
      'no-restricted-imports',
    ],
    [
      'a namespace import of vitest',
      "import * as testing from 'vitest';\nexport const tools = testing;\n",
      'no-restricted-imports',
    ],
    ['vi.mock', "import { vi } from 'vitest';\nvi.mock('./module');\n", 'no-restricted-properties'],
    ['vitest.mock', "import { vitest } from 'vitest';\nvitest.mock('./module');\n", 'no-restricted-properties'],
    ['vi.importMock', "import { vi } from 'vitest';\nawait vi.importMock('./module');\n", 'no-restricted-properties'],
    ['vi.mockObject', "import { vi } from 'vitest';\nvi.mockObject({});\n", 'no-restricted-properties'],
    ['vi.useFakeTimers', "import { vi } from 'vitest';\nvi.useFakeTimers();\n", 'no-restricted-properties'],
    ['vi.setSystemTime', "import { vi } from 'vitest';\nvi.setSystemTime(0);\n", 'no-restricted-properties'],
    ['vi.doMock', "import { vi } from 'vitest';\nvi.doMock('./module');\n", 'no-restricted-properties'],
    ['vi.spyOn', "import { vi } from 'vitest';\nvi.spyOn(console, 'log');\n", 'no-restricted-properties'],
    ['vi.fn', "import { vi } from 'vitest';\nexport const handler = vi.fn();\n", 'no-restricted-properties'],
    ['vi.stubGlobal', "import { vi } from 'vitest';\nvi.stubGlobal('fetch', null);\n", 'no-restricted-properties'],
    ['vi.stubEnv', "import { vi } from 'vitest';\nvi.stubEnv('MODE', 'test');\n", 'no-restricted-properties'],
    ['assigning globalThis.fetch', 'globalThis.fetch = async () => Response.error();\n', 'no-restricted-syntax'],
    ['assigning window.fetch', 'window.fetch = async () => Response.error();\n', 'no-restricted-syntax'],
    ['assigning fetch by computed key', "window['fetch'] = async () => Response.error();\n", 'no-restricted-syntax'],
    ['Reflect.set on fetch', "Reflect.set(globalThis, 'fetch', null);\n", 'no-restricted-syntax'],
    ['Object.assign of fetch', 'Object.assign(globalThis, { fetch: null });\n', 'no-restricted-syntax'],
    ['a Reflect.get call', "export const value: unknown = Reflect.get(globalThis, 'x');\n", 'no-restricted-globals'],
    [
      'Reflect reached through globalThis',
      "export const value: unknown = globalThis.Reflect.get(globalThis, 'x');\n",
      'no-restricted-syntax',
    ],
    [
      'Reflect reached by computed key',
      "export const value: unknown = globalThis['Reflect'].get(globalThis, 'x');\n",
      'no-restricted-syntax',
    ],
    [
      'destructured Reflect',
      'const { Reflect: reflection } = globalThis;\nexport const value = reflection;\n',
      'no-restricted-syntax',
    ],
    [
      'an ESLint directive',
      '// eslint-disable-next-line\nexport const value = 1;\n',
      '@eslint-community/eslint-comments/no-use',
    ],
    [
      'a TypeScript directive',
      '// @ts-expect-error\nexport const value: number = 1;\n',
      '@typescript-eslint/ban-ts-comment',
    ],
    ['explicit any', 'export const value: any = 1;\n', '@typescript-eslint/no-explicit-any'],
    ['a mocking library', "import nock from 'nock';\nexport const scope = nock;\n", 'no-restricted-imports'],
    [
      'a mocking library subpath',
      "import { setupServer } from 'msw/node';\nexport const server = setupServer;\n",
      'no-restricted-imports',
    ],
    ['a dynamic import of vitest', "export const testing = await import('vitest');\n", 'no-restricted-syntax'],
    [
      'Object.defineProperty on fetch',
      "Object.defineProperty(globalThis, 'fetch', { value: null });\n",
      'no-restricted-syntax',
    ],
    [
      'a dynamic import of a vitest subpath',
      "export const testing = await import('vitest/node');\n",
      'no-restricted-syntax',
    ],
    [
      'Object.assign with a quoted fetch key',
      "Object.assign(globalThis, { 'fetch': null });\n",
      'no-restricted-syntax',
    ],
    [
      'Object.defineProperties on fetch',
      'Object.defineProperties(globalThis, { fetch: { value: null } });\n',
      'no-restricted-syntax',
    ],
    ['sinon', "import sinon from 'sinon';\nexport const stub = sinon;\n", 'no-restricted-imports'],
    ['testdouble', "import td from 'testdouble';\nexport const double = td;\n", 'no-restricted-imports'],
    [
      'a module named like a mock',
      "import { thing } from './api-mock';\nexport const value = thing;\n",
      'no-restricted-imports',
    ],
    ['a spy library', "import { spy } from 'tinyspy';\nexport const watch = spy;\n", 'no-restricted-imports'],
  ])('rejects %s', async (_name, source, expectedRule) => {
    const found = await ruleIds(source);

    expect(found).toContain(expectedRule);
  });

  test.each([
    [
      'dangerouslySetInnerHTML',
      'export function Fixture(): React.JSX.Element {\n  return <div dangerouslySetInnerHTML={{ __html: "x" }} />;\n}\n',
      'no-restricted-syntax',
    ],
    [
      'an iframe srcDoc',
      'export function Fixture(): React.JSX.Element {\n  return <iframe title="x" srcDoc="<p>x</p>" />;\n}\n',
      'no-restricted-syntax',
    ],
    ['assigning innerHTML', "document.body.innerHTML = '<p>x</p>';\n", 'no-restricted-syntax'],
    ['assigning outerHTML', "document.body.outerHTML = '<p>x</p>';\n", 'no-restricted-syntax'],
    ['assigning innerHTML by computed key', "document.body['innerHTML'] = '<p>x</p>';\n", 'no-restricted-syntax'],
    [
      'assigning srcdoc',
      "export function fill(frame: HTMLIFrameElement): void {\n  frame.srcdoc = '<p>x</p>';\n}\n",
      'no-restricted-syntax',
    ],
    ['setting srcdoc as an attribute', "document.body.setAttribute('srcdoc', '<p>x</p>');\n", 'no-restricted-syntax'],
    ['insertAdjacentHTML', "document.body.insertAdjacentHTML('beforeend', '<p>x</p>');\n", 'no-restricted-properties'],
    ['document.write', "document.write('<p>x</p>');\n", 'no-restricted-properties'],
    ['document.writeln', "document.writeln('<p>x</p>');\n", 'no-restricted-properties'],
    ['document.cookie', 'export const cookies = document.cookie;\n', 'no-restricted-syntax'],
    ['document.cookie by computed key', "export const cookies = document['cookie'];\n", 'no-restricted-syntax'],
    [
      'createContextualFragment',
      "export const fragment = document.createRange().createContextualFragment('<p>x</p>');\n",
      'no-restricted-properties',
    ],
    [
      'DOMParser',
      "export const parsed = new DOMParser().parseFromString('<p>x</p>', 'text/html');\n",
      'no-restricted-globals',
    ],
    ['indexedDB', "export const opened = indexedDB.open('ovc');\n", 'no-restricted-globals'],
    ['window.indexedDB', "export const opened = window.indexedDB.open('ovc');\n", 'no-restricted-properties'],
    ['eval', "export const value: unknown = eval('1');\n", 'no-eval'],
    ['new Function', "export const run = new Function('return 1');\n", 'no-new-func'],
    ['localStorage', "export const stored = localStorage.getItem('ovc.theme');\n", 'no-restricted-globals'],
    ['sessionStorage', "export const stored = sessionStorage.getItem('ovc.theme');\n", 'no-restricted-globals'],
    [
      'window.localStorage',
      "export const stored = window.localStorage.getItem('ovc.theme');\n",
      'no-restricted-syntax',
    ],
    [
      'globalThis.sessionStorage',
      "export const stored = globalThis.sessionStorage.getItem('ovc.theme');\n",
      'no-restricted-syntax',
    ],
    ['self.localStorage', "export const stored = self.localStorage.getItem('ovc.theme');\n", 'no-restricted-syntax'],
    [
      "window['localStorage']",
      "export const stored = window['localStorage'].getItem('ovc.theme');\n",
      'no-restricted-syntax',
    ],
    [
      'an aliased window',
      "const w = window;\nexport const stored = w.localStorage.getItem('ovc.theme');\n",
      'no-restricted-syntax',
    ],
    ['defaultView', "export const stored = document.defaultView?.localStorage.getItem('x');\n", 'no-restricted-syntax'],
    [
      'destructured storage',
      'const { sessionStorage: kept } = window;\nexport const stored = kept;\n',
      'no-restricted-syntax',
    ],
    ['optional chaining', "export const stored = window?.localStorage.getItem('x');\n", 'no-restricted-syntax'],
    ['Reflect.get', "export const stored: unknown = Reflect.get(window, 'localStorage');\n", 'no-restricted-syntax'],
    ['an aliased document cookie', 'const d = document;\nexport const cookies = d.cookie;\n', 'no-restricted-syntax'],
    ['cookieStore', "export const cookies = window.cookieStore.get('x');\n", 'no-restricted-syntax'],
    [
      'Object.assign of innerHTML',
      "Object.assign(document.body, { innerHTML: '<p>x</p>' });\n",
      'no-restricted-syntax',
    ],
    [
      'createElement with dangerouslySetInnerHTML',
      "import { createElement } from 'react';\nexport const node = createElement('div', { dangerouslySetInnerHTML: { __html: 'x' } });\n",
      'no-restricted-syntax',
    ],
    ['setHTMLUnsafe', "document.body.setHTMLUnsafe('<p>x</p>');\n", 'no-restricted-properties'],
    ['an upper-case srcdoc attribute', "document.body.setAttribute('SRCDOC', 'x');\n", 'no-restricted-syntax'],
    ['an event-handler attribute', "document.body.setAttribute('onclick', 'x');\n", 'no-restricted-syntax'],
    [
      'a computed attribute name',
      "const name = 'id';\ndocument.body.setAttribute(name, 'x');\n",
      'no-restricted-syntax',
    ],
    ['a string timer', "setTimeout('alert(1)', 1);\n", '@typescript-eslint/no-implied-eval'],
    [
      'a quoted destructuring key',
      "const { 'localStorage': kept } = window;\nexport const stored = kept;\n",
      'no-restricted-syntax',
    ],
    ['a template-literal key', 'export const stored = window[`localStorage`];\n', 'no-restricted-syntax'],
    [
      'a property descriptor',
      "export const found = Object.getOwnPropertyDescriptor(window, 'localStorage');\n",
      'no-restricted-syntax',
    ],
    [
      'a storage event area',
      "addEventListener('storage', (event) => event.storageArea?.clear());\n",
      'no-restricted-syntax',
    ],
    ['a nested document.write', "window.document.write('<p>x</p>');\n", 'no-restricted-syntax'],
    ['setAttributeNS with a handler', "document.body.setAttributeNS(null, 'onclick', 'x');\n", 'no-restricted-syntax'],
    ['Reflect.set of innerHTML', "Reflect.set(document.body, 'innerHTML', '<p>x</p>');\n", 'no-restricted-syntax'],
    ['a template-literal cookie key', 'export const cookies = document[`cookie`];\n', 'no-restricted-syntax'],
  ])('rejects %s in application code', async (_name, source, expectedRule) => {
    const found = await ruleIds(source, componentPath);

    expect(found).toContain(expectedRule);
  });

  test('allows Web Storage only inside the preferences module', async () => {
    const source = "export const stored = window.localStorage.getItem('ovc.theme');\n";

    const inPreferences = await ruleIds(source);
    const elsewhere = await ruleIds(source, componentPath);

    expect(inPreferences).toEqual([]);
    expect(elsewhere).toContain('no-restricted-syntax');
  });

  test('applies the same rules to the scripts in public/ except the theme script', async () => {
    const source = "window.localStorage.getItem('ovc.theme');\nsetTimeout('alert(1)', 1);\n";

    const otherScript = await ruleIds(source, resolve(frontendRoot, 'public/other.js'));
    const themeScript = await ruleIds(
      "window.localStorage.getItem('ovc.theme');\n",
      resolve(frontendRoot, 'public/theme-init.js'),
    );

    expect(otherScript).toEqual(expect.arrayContaining(['no-restricted-syntax', 'no-implied-eval']));
    expect(themeScript).toEqual([]);
  });

  test.each([
    ['an end-to-end page script', 'e2e/observers.ts'],
    ['a frontend script', 'scripts/check-comments.ts'],
    ['a configuration file', 'playwright.config.ts'],
    ['a public script', 'public/theme-init.js'],
  ])('refuses a Reflect.get call in %s', async (_name, path) => {
    const source = "Reflect.get(globalThis, 'x');\n";

    const found = await ruleIds(source, resolve(frontendRoot, path));

    expect(found).toContain('no-restricted-globals');
  });

  test('accepts an ordinary attribute whose value looks like a handler name', async () => {
    const found = await ruleIds("document.body.setAttribute('title', 'one');\n", componentPath);

    expect(found).toEqual([]);
  });

  test('refuses the authentication fake and contract outside tests and allows them in tests', async () => {
    const source =
      "import { FakeAuthServer } from '../lib/api/fakeTransport.ts';\nexport const server = new FakeAuthServer();\n";

    const inProduction = await ruleIds(source, componentPath);
    const inTest = await ruleIds(source, resolve(frontendRoot, 'src/routes/access.test.ts'));

    expect(inProduction).toContain('no-restricted-imports');
    expect(inTest).not.toContain('no-restricted-imports');
  });

  test('refuses the authentication contract outside tests', async () => {
    const source =
      "import { authTransportContract } from '../lib/api/transportContract.ts';\nexport const contract = authTransportContract;\n";

    const messages = await ruleIds(source, componentPath);

    expect(messages).toContain('no-restricted-imports');
  });

  test.each([
    [
      "import { FakeSubmissionServer } from '../lib/api/fakeSubmissions.ts';\nexport const submissions = FakeSubmissionServer;\n",
    ],
    ["import { FakeChatServer } from '../lib/api/fakeChat.ts';\nexport const chat = FakeChatServer;\n"],
    ["import { uploadContract } from '../lib/api/uploadContract.ts';\nexport const contract = uploadContract;\n"],
  ])('refuses every fake and contract module outside tests and allows it in tests: %s', async (source) => {
    const inProduction = await ruleIds(source, componentPath);
    const inTest = await ruleIds(source, resolve(frontendRoot, 'src/routes/access.test.ts'));

    expect(inProduction).toContain('no-restricted-imports');
    expect(inTest).not.toContain('no-restricted-imports');
  });

  test('accepts plain typed code', async () => {
    const found = await ruleIds('export function double(value: number): number {\n  return value * 2;\n}\n');

    expect(found).toEqual([]);
  });

  test.each([
    ['a literal key', "export const label = t('library.title');\n"],
    ['a template key', 'export const label = t(`library.${String(1)}`);\n'],
  ])('refuses %s of the library texts outside the library, builder and student-view folders', async (_name, source) => {
    const found = await ruleIds(`declare function t(key: string): string;\n${source}`, componentPath);

    expect(found).toContain('no-restricted-syntax');
  });

  test('accepts a library text key inside the library folder', async () => {
    const source = "declare function t(key: string): string;\nexport const label = t('library.title');\n";

    const found = await ruleIds(source, resolve(frontendRoot, 'src/features/library/LibraryPage.tsx'));

    expect(found).not.toContain('no-restricted-syntax');
  });

  test.each([
    ['a builder module', "import { draft } from '../builder/x.ts';\nexport const shown = draft;\n"],
    ['the library folder', "import { library } from '../library';\nexport const shown = library;\n"],
  ])('refuses importing %s into the student view', async (_name, source) => {
    const found = await ruleIds(source, resolve(frontendRoot, 'src/features/assignment/StudentBlocks.tsx'));

    expect(found).toContain('no-restricted-imports');
  });

  test.each([
    ['a page', 'src/routes/NotFoundPage.tsx'],
    ['a student view', 'src/features/assignment/StudentBlocks.tsx'],
  ])('refuses importing Navigate into %s', async (_name, path) => {
    const source = "import { Navigate } from 'react-router';\nexport const redirect = Navigate;\n";

    const found = await ruleIds(source, resolve(frontendRoot, path));

    expect(found).toContain('no-restricted-imports');
  });

  test('accepts useNavigate from react-router in a page', async () => {
    const source = "import { useNavigate } from 'react-router';\nexport const hook = useNavigate;\n";

    const found = await ruleIds(source, componentPath);

    expect(found).not.toContain('no-restricted-imports');
  });

  test.each([
    ['a value import', "import { languages } from './languages.ts';\nexport const ru = { list: languages };\n"],
    ['a dynamic import', "export const ru = { later: import('./languages.ts') };\n"],
    ['a re-export', "export { languages } from './languages.ts';\n"],
    ['a call', 'export const ru = { stamp: String(1) };\n'],
    ['a function', 'export const ru = { stamp: (): string => "x" };\n'],
  ])('refuses %s in a language file', async (_name, source) => {
    const found = await ruleIds(source, resolve(frontendRoot, 'src/lib/i18n/ru.ts'));

    expect(found).toContain('no-restricted-syntax');
  });

  test('accepts texts with a type-only import in a language file', async () => {
    const source =
      "import type { Resources } from './resources.ts';\n\nexport const en: Resources = {} as Resources;\n";

    const found = await ruleIds(source, resolve(frontendRoot, 'src/lib/i18n/en.ts'));

    expect(found).not.toContain('no-restricted-syntax');
  });
});

describe('end-to-end request interception', () => {
  const specPath = resolve(frontendRoot, 'e2e/schedule.spec.ts');
  const languageSpecPath = resolve(frontendRoot, 'e2e/language.spec.ts');

  function routed(handler: string): string {
    return `import type { Page } from '@playwright/test';\n\nexport async function hold(page: Page): Promise<void> {\n  await page.route('**/api/v1/lessons', async (route) => {\n    ${handler}\n  });\n}\n`;
  }

  function onPage(body: string): string {
    return `import type { Page } from '@playwright/test';\n\nexport async function replace(page: Page): Promise<void> {\n  ${body}\n}\n`;
  }

  test.each([
    ['route.fulfill', "await route.fulfill({ status: 200, body: '{}' });"],
    ['route.fulfill by computed key', "await route['fulfill']({ status: 200 });"],
    ['route.fulfill by template key', 'await route[`fulfill`]({ status: 200 });'],
    ['route.continue with a changed URL', "await route.continue({ url: 'http://127.0.0.1/other' });"],
    ['route.continue with changed headers', 'await route.continue({ headers: {} });'],
    ['route.continue by computed key with a changed method', "await route['continue']({ method: 'GET' });"],
    ['route.continue called through call', "await route.continue.call(route, { postData: '' });"],
    ['route.continue held in a variable', 'const pass = route.continue;\n    await pass.call(route);'],
    ['route.fallback with a changed body', "await route.fallback({ postData: '' });"],
    ['route.fetch with a changed URL', "await route.fetch({ url: 'http://127.0.0.1/other' });"],
    ['route.fetch without arguments', 'await route.fetch();'],
    ['route.fetch by computed key', "await route['fetch']({ method: 'GET' });"],
    ['destructured route methods', 'const { fulfill } = route;\n    await fulfill.call(route, {});'],
    ['route.abort outside the language spec', 'await route.abort();'],
  ])('refuses %s in an end-to-end spec', async (_name, handler) => {
    const found = await ruleIds(routed(handler), specPath);

    expect(found).toContain('no-restricted-syntax');
  });

  test.each([
    ['page.routeFromHAR', "await page.routeFromHAR('recorded.har');"],
    ['page.routeWebSocket', "await page.routeWebSocket('**', () => undefined);"],
  ])('refuses %s in an end-to-end spec', async (_name, body) => {
    const found = await ruleIds(onPage(body), specPath);

    expect(found).toContain('no-restricted-syntax');
  });

  test('accepts a direct API request through request.fetch and page.request.fetch', async () => {
    const source = onPage(
      "await page.request.fetch('/api/v1/health/live', { method: 'OPTIONS' });\n  const request = page.request;\n  await request.fetch('/api/v1/health/live');",
    );

    const found = await ruleIds(source, specPath);

    expect(found).not.toContain('no-restricted-syntax');
  });

  test.each([
    ['route.continue without arguments', 'await route.continue();'],
    ['route.fallback without arguments', 'await route.fallback();'],
  ])('accepts %s in an end-to-end spec', async (_name, handler) => {
    const found = await ruleIds(routed(handler), specPath);

    expect(found).not.toContain('no-restricted-syntax');
  });

  test('accepts route.abort without arguments only in the language spec', async () => {
    const source = routed('await route.abort();');

    const inLanguageSpec = await ruleIds(source, languageSpecPath);
    const inOtherSpec = await ruleIds(source, specPath);

    expect(inLanguageSpec).not.toContain('no-restricted-syntax');
    expect(inOtherSpec).toContain('no-restricted-syntax');
  });

  test.each([
    ['route.abort with an error code', "await route.abort('failed');"],
    ['route.fulfill', 'await route.fulfill({ status: 500 });'],
    ['route.continue with a changed URL', "await route.continue({ url: 'http://127.0.0.1/other' });"],
  ])('refuses %s in the language spec', async (_name, handler) => {
    const found = await ruleIds(routed(handler), languageSpecPath);

    expect(found).toContain('no-restricted-syntax');
  });
});
