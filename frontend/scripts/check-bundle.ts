import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

import {
  buildManifestPath,
  checkPageChunk,
  checkSharedPage,
  checkStudentReach,
  checkBundle,
  type CommittedPublicFiles,
  committedPublicFiles,
  manifestNamedFiles,
  moduleGraphPath,
  parseManifest,
  ownedPages,
  parseModuleGraph,
  type ServedEntry,
  type ServedEntryKind,
  sharedLessonPage,
  studentPages,
  tutorOnlyFolders,
  unexpectedServedEntries,
} from './bundle-budget.ts';
import { pushWorkerEntry, pushWorkerFileName } from './push-worker.ts';

const frontendRoot = resolve(import.meta.dirname, '..');
const distRoot = resolve(frontendRoot, 'dist');
const pagePattern = /Pages?\.tsx$/;
const publicFolder = 'public';

function pageModules(): string[] {
  const features = resolve(frontendRoot, 'src', 'features');
  return readdirSync(features, { recursive: true, encoding: 'utf8' })
    .filter((name) => pagePattern.test(name))
    .map((name) => relative(frontendRoot, join(features, name)))
    .sort();
}

function entryKind(path: string): ServedEntryKind {
  const entry = lstatSync(path);
  if (entry.isSymbolicLink()) {
    return 'link';
  }
  if (entry.isDirectory()) {
    return 'directory';
  }
  return entry.isFile() ? 'file' : 'other';
}

function servedEntries(root: string): ServedEntry[] {
  return readdirSync(root, { recursive: true, encoding: 'utf8' }).map((name) => ({
    path: name,
    kind: entryKind(join(root, name)),
  }));
}

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: frontendRoot, encoding: 'utf8' });
}

function committedPublic(): CommittedPublicFiles {
  return committedPublicFiles(
    publicFolder,
    {
      indexEntries: git('ls-files', '-s', '-v', '-z', '--', publicFolder),
      uncommitted: git('status', '--porcelain', '-z', '--untracked-files=all', '--', publicFolder),
    },
    (path) => entryKind(join(frontendRoot, path)),
  );
}

function gzipSize(file: string): number {
  return gzipSync(readFileSync(join(distRoot, file))).byteLength;
}

function manifestJson(): unknown {
  try {
    return JSON.parse(readFileSync(buildManifestPath, 'utf8'));
  } catch (error) {
    throw new Error('build-report/manifest.json is missing or unreadable; run pnpm build first', { cause: error });
  }
}

function moduleGraphJson(): unknown {
  try {
    return JSON.parse(readFileSync(moduleGraphPath, 'utf8'));
  } catch (error) {
    throw new Error('build-report/module-graph.json is missing or unreadable; run pnpm build first', { cause: error });
  }
}

if (existsSync(join(distRoot, '.vite'))) {
  process.stderr.write('dist/.vite exists: the build left its manifest in the served build\n');
  process.exit(1);
}
const manifest = parseManifest(manifestJson());
const publicFiles = committedPublic();
if (publicFiles.problems.length > 0) {
  process.stderr.write(`${publicFiles.problems.join('\n')}\n`);
  process.exit(1);
}
const worker = manifest.get(pushWorkerEntry);
const entries = servedEntries(distRoot);
if (
  worker?.isEntry !== true ||
  worker.file !== pushWorkerFileName ||
  !entries.some(({ path, kind }) => path === worker.file && kind === 'file')
) {
  process.stderr.write('the build must emit the standalone push worker as /sw.js\n');
  process.exit(1);
}
const rootFiles = new Set([...publicFiles.files, worker.file]);
const unexpected = unexpectedServedEntries(entries, {
  trackedPublicFiles: rootFiles,
  namedAssets: manifestNamedFiles(manifest),
});
if (unexpected.length > 0) {
  process.stderr.write(`dist/ holds entries the served build must not contain:\n${unexpected.join('\n')}\n`);
  process.exit(1);
}
const pages = pageModules();
if (pages.length === 0) {
  process.stderr.write('No page module was found in src/features; the bundle check would prove nothing\n');
  process.exit(1);
}
const budget = checkBundle(manifest, pages, gzipSize);
const graph = parseModuleGraph(moduleGraphJson());
if (graph.modules.some(({ id }) => id.startsWith('src/lib/push/') && id.endsWith('.fixture.ts'))) {
  process.stderr.write('the served build imports a synthetic Push fixture\n');
  process.exit(1);
}
const reports = [
  budget,
  ...ownedPages.map((owned) => checkPageChunk(manifest, graph, pages, gzipSize, owned)),
  checkStudentReach(graph, studentPages, tutorOnlyFolders),
  checkSharedPage(graph, sharedLessonPage),
];
const report = {
  lines: reports.flatMap((entry) => entry.lines),
  failures: reports.flatMap((entry) => entry.failures),
};
process.stdout.write(`${report.lines.join('\n')}\n`);
if (report.failures.length > 0) {
  process.stderr.write(`The bundle is outside its budget:\n${report.failures.join('\n')}\n`);
  process.exit(1);
}
