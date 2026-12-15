import eslintComments from '@eslint-community/eslint-plugin-eslint-comments';
import js from '@eslint/js';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

import { languageChunks } from './scripts/bundle-budget.ts';

const testDoubleMessage = 'Use a fake behind an injected interface instead of replacing behavior.';
const fetchMessage = 'Do not replace fetch; inject a fake client instead.';

const forbiddenTestDoubles = [
  'mock',
  'doMock',
  'importMock',
  'mockObject',
  'spyOn',
  'fn',
  'stubGlobal',
  'stubEnv',
  'useFakeTimers',
  'setSystemTime',
].flatMap((property) => [
  { object: 'vi', property, message: testDoubleMessage },
  { object: 'vitest', property, message: testDoubleMessage },
]);

const controlledCaptureMessage =
  'ADR-0009 item 17 confines the controlled capture to LessonLobby.test.tsx and mediaPreview.test.ts.';

const forbiddenDynamicImports = [
  { selector: 'ImportExpression[source.value=/^vitest(\\/|$)/]', message: testDoubleMessage },
  { selector: 'ImportExpression[source.value=/fakeMediaCapture/]', message: controlledCaptureMessage },
];

const forbiddenFetchReplacement = [
  {
    selector:
      "CallExpression[callee.object.name='Object'][callee.property.name=/^(defineProperties|assign)$/] Property[key.value='fetch']",
    message: fetchMessage,
  },
  { selector: "AssignmentExpression > MemberExpression.left[property.name='fetch']", message: fetchMessage },
  { selector: "AssignmentExpression > MemberExpression.left[property.value='fetch']", message: fetchMessage },
  { selector: "AssignmentExpression > Identifier.left[name='fetch']", message: fetchMessage },
  {
    selector:
      "CallExpression[callee.object.name='Object'][callee.property.name='defineProperty'] > Literal[value='fetch']",
    message: fetchMessage,
  },
  {
    selector:
      "CallExpression[callee.object.name='Reflect'][callee.property.name=/^(set|defineProperty)$/] > Literal[value='fetch']",
    message: fetchMessage,
  },
  {
    selector:
      "CallExpression[callee.object.name='Object'][callee.property.name=/^(defineProperties|assign)$/] Property[key.name='fetch']",
    message: fetchMessage,
  },
];

const reflectMessage =
  'AGENTS.md, types are precise and safe: no Reflect API in hand-written TypeScript and JavaScript; use typed access instead.';

const forbiddenReflectGlobals = [{ name: 'Reflect', message: reflectMessage }];

const forbiddenReflectSyntax = [
  { selector: "MemberExpression[property.name='Reflect']", message: reflectMessage },
  { selector: "MemberExpression[property.value='Reflect']", message: reflectMessage },
  { selector: "MemberExpression > TemplateLiteral.property[quasis.0.value.raw='Reflect']", message: reflectMessage },
  { selector: "ObjectPattern > Property[key.name='Reflect']", message: reflectMessage },
  { selector: "ObjectPattern > Property[key.value='Reflect']", message: reflectMessage },
];

const domSinkMessage = 'Render text through React; never write HTML, run strings as code or parse markup.';
const cookieMessage = 'OVC keeps tokens out of script-readable cookies; the refresh cookie is HttpOnly.';
const storageMessage = 'Web Storage is used only through src/lib/preferences.';
const indexedDbMessage = 'OVC stores nothing in IndexedDB.';

const globalObjects = ['window', 'globalThis', 'self'];

const captureMessage = 'Local media is confined to mediaCapture.ts; peer connections and recording are forbidden.';
const captureConstructors = ['RTCPeerConnection', 'webkitRTCPeerConnection', 'MediaRecorder', 'ImageCapture'];
const captureProperties = ['getDisplayMedia', 'captureStream', 'getUserMedia', 'enumerateDevices'];
const adapterCaptureProperties = new Set(['getUserMedia', 'enumerateDevices']);
const forbiddenCaptureSyntax = [...captureConstructors, ...captureProperties].flatMap(
  (name): { selector: string; message: string }[] => [
    { selector: `MemberExpression[property.value='${name}']`, message: captureMessage },
    { selector: `MemberExpression > TemplateLiteral.property[quasis.0.value.raw='${name}']`, message: captureMessage },
    { selector: `ObjectPattern > Property[key.name='${name}']`, message: captureMessage },
    { selector: `ObjectPattern > Property[key.value='${name}']`, message: captureMessage },
  ],
);

const forbiddenDomProperties = [
  ...captureProperties.map((property): { property: string; message: string } => ({
    property,
    message: captureMessage,
  })),
  { property: 'insertAdjacentHTML', message: domSinkMessage },
  { property: 'createContextualFragment', message: domSinkMessage },
  { object: 'document', property: 'write', message: domSinkMessage },
  { object: 'document', property: 'writeln', message: domSinkMessage },
  { property: 'setHTMLUnsafe', message: domSinkMessage },
  { property: 'parseHTMLUnsafe', message: domSinkMessage },
  ...captureConstructors.map((property): { property: string; message: string } => ({
    property,
    message: captureMessage,
  })),
  ...globalObjects.flatMap((object) => [
    { object, property: 'indexedDB', message: indexedDbMessage },
    { object, property: 'eval', message: domSinkMessage },
    { object, property: 'Function', message: domSinkMessage },
    { object, property: 'DOMParser', message: domSinkMessage },
  ]),
];

const storageNames = '/^(localStorage|sessionStorage)$/';
const htmlPropertyNames = '/^(innerHTML|outerHTML|srcdoc|srcDoc|dangerouslySetInnerHTML)$/';
const lookupSinkNames = '/^(innerHTML|outerHTML|srcdoc|cookie|cookieStore)$/';

const forbiddenStorageSyntax = [
  { selector: `MemberExpression[property.name=${storageNames}]`, message: storageMessage },
  { selector: `MemberExpression[property.value=${storageNames}]`, message: storageMessage },
  {
    selector: `MemberExpression > TemplateLiteral.property[quasis.0.value.raw=${storageNames}]`,
    message: storageMessage,
  },
  { selector: `ObjectPattern > Property[key.name=${storageNames}]`, message: storageMessage },
  { selector: `ObjectPattern > Property[key.value=${storageNames}]`, message: storageMessage },
  {
    selector: `CallExpression[callee.object.name=/^(Reflect|Object)$/] > Literal[value=${storageNames}]`,
    message: storageMessage,
  },
  {
    selector: `CallExpression[callee.object.name=/^(Reflect|Object)$/] > TemplateLiteral[quasis.0.value.raw=${storageNames}]`,
    message: storageMessage,
  },
  { selector: "MemberExpression[property.name='storageArea']", message: storageMessage },
];

const forbiddenDomSyntax = [
  ...forbiddenCaptureSyntax,
  { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: domSinkMessage },
  { selector: 'JSXAttribute[name.name=/^src[Dd]oc$/]', message: domSinkMessage },
  {
    selector: 'AssignmentExpression > MemberExpression.left[property.name=/^(innerHTML|outerHTML|srcdoc)$/]',
    message: domSinkMessage,
  },
  {
    selector: 'AssignmentExpression > MemberExpression.left[property.value=/^(innerHTML|outerHTML|srcdoc)$/]',
    message: domSinkMessage,
  },
  {
    selector:
      "CallExpression[callee.property.name='setAttribute'] > Literal.arguments:nth-child(1)[value=/^(srcdoc|on.*)$/i]",
    message: domSinkMessage,
  },
  {
    selector:
      "CallExpression[callee.property.name='setAttributeNS'] > Literal.arguments:nth-child(2)[value=/^(srcdoc|on.*)$/i]",
    message: domSinkMessage,
  },
  {
    selector: "CallExpression[callee.property.name='setAttribute'][arguments.0.type!='Literal']",
    message: 'Name the attribute with a literal so the lint rules can check it.',
  },
  { selector: `Property[key.name=${htmlPropertyNames}]`, message: domSinkMessage },
  { selector: `Property[key.value=${htmlPropertyNames}]`, message: domSinkMessage },
  { selector: "NewExpression[callee.name='DOMParser']", message: domSinkMessage },
  {
    selector:
      'MemberExpression[property.name=/^(write|writeln)$/] > MemberExpression.object[property.name=/^(document|ownerDocument)$/]',
    message: domSinkMessage,
  },
  { selector: 'MemberExpression[property.name=/^(cookie|cookieStore)$/]', message: cookieMessage },
  { selector: 'MemberExpression[property.value=/^(cookie|cookieStore)$/]', message: cookieMessage },
  {
    selector: `MemberExpression > TemplateLiteral.property[quasis.0.value.raw=${lookupSinkNames}]`,
    message: domSinkMessage,
  },
  {
    selector: `CallExpression[callee.object.name='Reflect'] > Literal[value=${lookupSinkNames}]`,
    message: domSinkMessage,
  },
];

const forbiddenDomGlobals = [
  ...captureConstructors.map((name): { name: string; message: string } => ({ name, message: captureMessage })),
  { name: 'indexedDB', message: indexedDbMessage },
  { name: 'DOMParser', message: domSinkMessage },
];

const forbiddenStorageGlobals = [
  { name: 'localStorage', message: storageMessage },
  { name: 'sessionStorage', message: storageMessage },
  { name: 'cookieStore', message: cookieMessage },
];

const controlledCaptureFiles = [
  'src/features/schedule/LessonLobby.test.tsx',
  'src/features/schedule/mediaPreview.test.ts',
];

const controlledCapturePattern = {
  group: ['./fakeMediaCapture', '**/fakeMediaCapture*'],
  message: controlledCaptureMessage,
};

const testDoubleImports = {
  paths: [
    { name: 'vitest', importNames: ['vi', 'vitest'], message: testDoubleMessage },
    { name: 'msw', message: testDoubleMessage },
    { name: 'nock', message: testDoubleMessage },
    { name: 'sinon', message: testDoubleMessage },
    { name: 'testdouble', message: testDoubleMessage },
    { name: 'tinyspy', message: testDoubleMessage },
  ],
  patterns: [{ group: ['*mock*', 'msw/*', 'sinon/*', 'testdouble/*'], message: testDoubleMessage }],
};

const forbiddenTestDoubleImports = {
  ...testDoubleImports,
  patterns: [...testDoubleImports.patterns, controlledCapturePattern],
};

const testOnlyModuleImports = {
  ...forbiddenTestDoubleImports,
  paths: [
    ...forbiddenTestDoubleImports.paths,
    {
      name: 'react-router',
      importNames: ['Navigate'],
      message: 'Redirect with Redirect from src/routes/effectNavigation.ts, which navigates after the effects pass',
    },
  ],
  patterns: [
    ...forbiddenTestDoubleImports.patterns,
    {
      group: ['**/fake*', '**/*Contract*'],
      message: 'Fakes and contracts are for tests; production code uses the real adapter',
    },
  ],
};

const studentViewImports = {
  ...testOnlyModuleImports,
  patterns: [
    ...testOnlyModuleImports.patterns,
    {
      group: [
        '**/builder',
        '**/builder/*',
        '**/library',
        '**/library/*',
        '**/homework',
        '**/homework/*',
        '**/review',
        '**/review/*',
      ],
      message: 'The student view never reaches tutor code, so answer keys cannot enter it',
    },
  ],
};

const featureTextFolders = [
  'src/features/library/**',
  'src/features/builder/**',
  'src/features/assignment/**',
  'src/features/home/TodoPanel.tsx',
  'src/features/home/CheckedPanel.tsx',
  'src/features/home/TodayPage.tsx',
  'src/features/home/LeadLesson.tsx',
  'src/features/home/TodayLessons.tsx',
  'src/features/home/NeedsAttention.tsx',
  'src/features/home/InviteCard.tsx',
  'src/features/home/HomeLessons.tsx',
  'src/features/home/UnconfirmedSections.tsx',
  'src/features/auth/ReclaimPage.tsx',
  'src/features/auth/PasswordPages.tsx',
  'src/features/auth/VerifyEmailPage.tsx',
  'src/features/auth/SignUpPages.tsx',
  'src/features/auth/CheckEmail.tsx',
  'src/features/auth/ExternalSignIn.tsx',
  'src/features/auth/ExternalLinkPage.tsx',
  'src/features/students/StudentCardPage.tsx',
  'src/features/students/CardTiles.tsx',
  'src/features/students/JoinRequests.tsx',
  'src/features/students/AddStudentDialog.tsx',
  'src/features/students/InvitationLink.tsx',
  'src/features/groups/**',
  'src/features/tutors/MyTutorsPage.tsx',
  'src/features/tutors/TutorList.tsx',
  'src/features/tutors/SentRequests.tsx',
  'src/features/program/MyProgramsPage.tsx',
  'src/features/program/ProgramMaterials.tsx',
  'src/features/program/StudentHomeworkLinks.tsx',
  'src/features/program/StudentProgram.tsx',
  'src/features/tutors/StopStudying.tsx',
  'src/features/schedule/LessonPage.tsx',
  'src/features/schedule/LessonRoom.tsx',
  'src/features/schedule/LessonDialogs.tsx',
  'src/features/schedule/LessonMaterials.tsx',
  'src/features/schedule/SchedulePage.tsx',
  'src/features/schedule/WeekGrid.tsx',
  'src/features/schedule/MonthGrid.tsx',
  'src/features/schedule/Agenda.tsx',
  'src/features/schedule/QuickCreateLesson.tsx',
];

const featureTextMessage = 'Feature text sections load only with their own pages, so other code cannot read them';

const forbiddenFeatureTextKeys = [
  "CallExpression[callee.name='t'] > Literal[value=/^(library|builder|assignment|homeworkPanels|reclaim|studentCard|groups|myTutors|joinRequests|lessonPage|schedulePage|accountPages|studentInvitation)\\./]",
  "CallExpression[callee.name='t'] > TemplateLiteral[quasis.0.value.raw=/^(library|builder|assignment|homeworkPanels|reclaim|studentCard|groups|myTutors|joinRequests|lessonPage|schedulePage|accountPages|studentInvitation)\\./]",
].map((selector) => ({ selector, message: featureTextMessage }));

const bareNextPageMessage =
  'Load the next page with loadNextPage from components/ui/moreRows.ts, which never cancels a refetch in flight.';

const forbiddenBareNextPage = [
  "CallExpression[callee.property.name='fetchNextPage']:not(:has(Property[key.name='cancelRefetch'][value.value=false]))",
  "CallExpression[callee.name='fetchNextPage']",
].map((selector) => ({ selector, message: bareNextPageMessage }));

const languageTextsMessage =
  'A language file holds only its texts: it loads before the first render, so it imports only types and runs no code.';

const languageTextsSyntax = [
  "ImportDeclaration[importKind!='type']",
  'ImportExpression',
  'ExportAllDeclaration',
  'ExportNamedDeclaration[source]',
  'CallExpression',
  'NewExpression',
  'TaggedTemplateExpression',
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
  'ClassDeclaration',
].map((selector) => ({ selector, message: languageTextsMessage }));

const routeMessage =
  'AGENTS.md, no mocks, and ADR-0009 item 9: an end-to-end route may only hold a request and pass it on unchanged with route.continue() or route.fallback(), and abort it only in the language-chunk load failure test.';

const passingRouteMethods = '/^(continue|fallback)$/';
const replacingRouteMethods = '/^(fulfill|routeFromHAR|routeWebSocket)$/';
const routeMethodNames = '/^(continue|fallback|fulfill|fetch|abort|routeFromHAR|routeWebSocket)$/';

const forbiddenRouteHandling = [
  `MemberExpression[property.name=${passingRouteMethods}]:not(CallExpression[arguments.length=0] > MemberExpression.callee)`,
  `MemberExpression[property.value=${passingRouteMethods}]:not(CallExpression[arguments.length=0] > MemberExpression.callee)`,
  `MemberExpression[property.name=${replacingRouteMethods}]`,
  `MemberExpression[property.value=${replacingRouteMethods}]`,
  `MemberExpression[property.name='fetch']:not([object.name='request']):not([object.property.name='request'])`,
  `MemberExpression[property.value='fetch']`,
  `MemberExpression > TemplateLiteral.property[quasis.0.value.raw=${routeMethodNames}]`,
  `ObjectPattern > Property[key.name=${routeMethodNames}]`,
  `ObjectPattern > Property[key.value=${routeMethodNames}]`,
].map((selector) => ({ selector, message: routeMessage }));

const forbiddenRouteAbort = ["MemberExpression[property.name='abort']", "MemberExpression[property.value='abort']"].map(
  (selector) => ({ selector, message: routeMessage }),
);

const forbiddenRouteAbortWithArguments = [
  "MemberExpression[property.name='abort']:not(CallExpression[arguments.length=0] > MemberExpression.callee)",
  "MemberExpression[property.value='abort']",
].map((selector) => ({ selector, message: routeMessage }));

const languageChunkFailureSpec = 'e2e/language.spec.ts';

const syntheticMessage = 'ADR-0009 item 17 confines synthetic media to the lesson-lobby fixture and suites.';
const syntheticOptionNames =
  '/^(--use-fake-|--use-file-for-fake-|--auto-accept-camera|media\\.navigator\\.|permissions\\.default\\.)/';
const forbiddenSyntheticOptions = [
  { selector: `Literal[value=${syntheticOptionNames}]`, message: syntheticMessage },
  { selector: `TemplateLiteral[quasis.0.value.raw=${syntheticOptionNames}]`, message: syntheticMessage },
];

const forbiddenSyntheticLaunch = [
  ...forbiddenSyntheticOptions,
  { selector: "Property[key.name='channel'][value.type='Literal']", message: syntheticMessage },
];

export default defineConfig(
  { ignores: ['dist', 'node_modules', 'playwright-report', 'test-results', 'src/lib/api/schema.ts'] },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/explicit-function-return-type': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-expect-error': true, 'ts-ignore': true, 'ts-nocheck': true, 'ts-check': true },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat['recommended-latest'], jsxA11y.flatConfigs.strict],
    languageOptions: { globals: globals.browser },
    rules: {
      'jsx-a11y/no-noninteractive-tabindex': ['error', { tags: [], roles: ['separator'] }],
    },
  },
  {
    files: ['src/components/frame/PanelSeparator.tsx'],
    rules: {
      'jsx-a11y/no-noninteractive-element-interactions': 'off',
    },
  },
  {
    files: ['public/**/*.js'],
    languageOptions: { globals: globals.browser, sourceType: 'script' },
  },
  {
    files: ['*.ts', 'scripts/**/*.ts', 'e2e/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    plugins: { '@eslint-community/eslint-comments': eslintComments },
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' },
    rules: {
      '@eslint-community/eslint-comments/no-use': ['error', { allow: [] }],
      'no-restricted-properties': ['error', ...forbiddenTestDoubles],
      'no-restricted-syntax': [
        'error',
        ...forbiddenFetchReplacement,
        ...forbiddenDynamicImports,
        ...forbiddenReflectSyntax,
        ...forbiddenSyntheticLaunch,
      ],
      'no-restricted-globals': ['error', ...forbiddenReflectGlobals],
      'no-restricted-imports': ['error', forbiddenTestDoubleImports],
    },
  },
  {
    files: ['e2e/**/*.ts'],
    ignores: [languageChunkFailureSpec],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...forbiddenFetchReplacement,
        ...forbiddenDynamicImports,
        ...forbiddenReflectSyntax,
        ...forbiddenRouteHandling,
        ...forbiddenRouteAbort,
        ...forbiddenSyntheticLaunch,
      ],
    },
  },
  {
    files: [languageChunkFailureSpec],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...forbiddenFetchReplacement,
        ...forbiddenDynamicImports,
        ...forbiddenReflectSyntax,
        ...forbiddenRouteHandling,
        ...forbiddenRouteAbortWithArguments,
        ...forbiddenSyntheticLaunch,
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/**/*.test.{ts,tsx}',
      'src/lib/api/fakeTransport.ts',
      'src/features/schedule/fakeMediaCapture.ts',
      'src/lib/api/fakeSubmissions.ts',
      'src/lib/api/fakeChat.ts',
      'src/lib/api/fakeGroups.ts',
      'src/lib/api/fakeLibrary.ts',
      'src/lib/realtime/fakeGateway.ts',
    ],
    rules: { 'no-restricted-imports': ['error', testOnlyModuleImports] },
  },
  {
    files: [
      'src/features/assignment/**/*.{ts,tsx}',
      'src/features/home/TodoPanel.tsx',
      'src/features/home/CheckedPanel.tsx',
    ],
    ignores: ['src/**/*.test.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', studentViewImports] },
  },
  {
    files: ['src/**/*.{ts,tsx}', 'public/**/*.js'],
    rules: {
      'no-eval': 'error',
      'no-implied-eval': 'off',
      '@typescript-eslint/no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-properties': ['error', ...forbiddenTestDoubles, ...forbiddenDomProperties],
      'no-restricted-syntax': [
        'error',
        ...forbiddenFetchReplacement,
        ...forbiddenDynamicImports,
        ...forbiddenReflectSyntax,
        ...forbiddenDomSyntax,
        ...forbiddenStorageSyntax,
        ...forbiddenBareNextPage,
        ...forbiddenSyntheticOptions,
      ],
      'no-restricted-globals': [
        'error',
        ...forbiddenReflectGlobals,
        ...forbiddenDomGlobals,
        ...forbiddenStorageGlobals,
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: [...featureTextFolders, 'src/**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...forbiddenFetchReplacement,
        ...forbiddenDynamicImports,
        ...forbiddenReflectSyntax,
        ...forbiddenDomSyntax,
        ...forbiddenStorageSyntax,
        ...forbiddenBareNextPage,
        ...forbiddenFeatureTextKeys,
        ...forbiddenSyntheticOptions,
      ],
    },
  },
  {
    files: ['public/**/*.js'],
    rules: { '@typescript-eslint/no-implied-eval': 'off', 'no-implied-eval': 'error' },
  },
  {
    files: languageChunks.map(({ module }) => module),
    rules: {
      'no-restricted-syntax': [
        'error',
        ...forbiddenFetchReplacement,
        ...forbiddenDynamicImports,
        ...forbiddenReflectSyntax,
        ...forbiddenDomSyntax,
        ...forbiddenStorageSyntax,
        ...languageTextsSyntax,
        ...forbiddenSyntheticOptions,
      ],
    },
  },
  {
    files: ['src/lib/preferences/store.ts', 'public/theme-init.js'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...forbiddenFetchReplacement,
        ...forbiddenDynamicImports,
        ...forbiddenReflectSyntax,
        ...forbiddenDomSyntax,
        ...forbiddenSyntheticOptions,
      ],
      'no-restricted-globals': [
        'error',
        ...forbiddenReflectGlobals,
        ...forbiddenDomGlobals,
        { name: 'cookieStore', message: cookieMessage },
      ],
    },
  },
  {
    files: ['src/features/schedule/mediaCapture.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        ...forbiddenTestDoubles,
        ...forbiddenDomProperties.filter((rule): boolean => !adapterCaptureProperties.has(rule.property)),
      ],
      'no-restricted-syntax': [
        'error',
        ...forbiddenFetchReplacement,
        ...forbiddenDynamicImports,
        ...forbiddenReflectSyntax,
        ...forbiddenDomSyntax.filter(
          (rule): boolean =>
            ![...adapterCaptureProperties].some((name): boolean => rule.selector.includes(`'${name}'`)),
        ),
        ...forbiddenStorageSyntax,
        ...forbiddenBareNextPage,
        ...forbiddenFeatureTextKeys,
        ...forbiddenSyntheticOptions,
      ],
    },
  },
  {
    files: ['e2e/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          ...forbiddenTestDoubleImports,
          patterns: [
            ...forbiddenTestDoubleImports.patterns,
            { group: ['./synthetic-media', '**/synthetic-media*'], message: syntheticMessage },
          ],
        },
      ],
    },
  },
  {
    files: ['e2e/lesson-lobby.spec.ts', 'e2e/lesson-lobby-refusals.spec.ts'],
    rules: { 'no-restricted-imports': ['error', forbiddenTestDoubleImports] },
  },
  {
    files: controlledCaptureFiles,
    rules: { 'no-restricted-imports': ['error', testDoubleImports] },
  },
  {
    files: ['eslint.config.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...forbiddenFetchReplacement,
        ...forbiddenDynamicImports,
        ...forbiddenReflectSyntax,
      ],
    },
  },
  {
    files: ['src/features/program/ProgramVideo.tsx'],
    rules: { 'jsx-a11y/media-has-caption': 'off' },
  },
  {
    files: ['e2e/synthetic-media.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...forbiddenFetchReplacement,
        ...forbiddenDynamicImports,
        ...forbiddenReflectSyntax,
        ...forbiddenRouteHandling,
        ...forbiddenRouteAbort,
      ],
    },
  },
);
