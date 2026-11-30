import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import ts from 'typescript';

import { type UnderlineProblemKind, collectClasses, missingClasses, underlineProblems } from './tailwind-classes.ts';

const frontendRoot = resolve(import.meta.dirname, '..');
const assets = resolve(frontendRoot, 'dist', 'assets');

function builtCss(): string {
  const files = readdirSync(assets).filter((name) => name.endsWith('.css'));
  if (files.length === 0) {
    throw new Error('dist/assets holds no stylesheet; run pnpm build first');
  }
  return files.map((name) => readFileSync(join(assets, name), 'utf8')).join('\n');
}

function program(): { program: ts.Program; files: string[] } {
  const configPath = resolve(frontendRoot, 'tsconfig.app.json');
  const config = ts.readConfigFile(configPath, (path) => ts.sys.readFile(path));
  if (config.error !== undefined) {
    throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
  }
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, frontendRoot);
  const files = parsed.fileNames.filter((name) => name.endsWith('.tsx'));
  return { program: ts.createProgram(parsed.fileNames, parsed.options), files };
}

const { program: compiled, files } = program();
const { uses, joined } = collectClasses(compiled, files);
if (uses.length === 0) {
  process.stderr.write('No className was found in src/; the class check would prove nothing\n');
  process.exit(1);
}
const runningTextFiles: ReadonlySet<string> = new Set([
  'src/features/messages/MessageBody.tsx',
  'src/lib/markdown/Markdown.tsx',
  'src/features/auth/SignUpPages.tsx',
  'src/features/auth/CheckEmail.tsx',
]);
const pendingInR2b: ReadonlySet<string> = new Set([
  'src/features/schedule/LessonMaterials.tsx',
  'src/features/schedule/MonthGrid.tsx',
  'src/features/schedule/MaterialPicker.tsx',
  'src/features/auth/SignInPage.tsx',
  'src/features/auth/InvitationPage.tsx',
  'src/features/groups/GroupPage.tsx',
  'src/features/homework/TemplatePicker.tsx',
  'src/features/tutors/TutorList.tsx',
]);
const pendingInR3: ReadonlySet<string> = new Set([
  'src/features/messages/Quote.tsx',
  'src/features/messages/Conversation.tsx',
]);
const underlineExplanations: Readonly<Record<UnderlineProblemKind, string>> = {
  underlined: 'underlined at rest outside running text; use a text button, a link or BackLink',
  textDecoration: 'sets text decoration through an arbitrary value',
  stalePending: 'is listed as pending but no longer underlines anything; remove it from the list',
};

const missing = missingClasses(uses, builtCss());
const underlines = underlineProblems(
  uses.map((use) => ({ token: use.token, file: relative(frontendRoot, use.file) })),
  { runningText: runningTextFiles, pending: new Set([...pendingInR2b, ...pendingInR3]) },
);
if (missing.length > 0) {
  const lines = missing.map((use) => `${relative(frontendRoot, use.file)}: ${use.token}`);
  process.stderr.write(`These classes produce no CSS in the build:\n${lines.join('\n')}\n`);
}
if (underlines.length > 0) {
  const lines = underlines.map((problem) => `${problem.file}: ${problem.token} ${underlineExplanations[problem.kind]}`);
  process.stderr.write(`These classes break the underline rule:\n${lines.join('\n')}\n`);
}
if (joined.length > 0) {
  const lines = joined.map((use) => `${relative(frontendRoot, use.file)}: ${use.token}`);
  process.stderr.write(
    `These class names are joined to a template expression; separate them with a space or write the whole class in a literal:\n${lines.join('\n')}\n`,
  );
}
if (missing.length > 0 || underlines.length > 0 || joined.length > 0) {
  process.exit(1);
}
