import { readdirSync } from 'node:fs';
import { basename, join } from 'node:path';

import { devices } from '@playwright/test';
import { expect, test } from 'vitest';

import { browserProjects } from './spec-groups.ts';

const root = join(import.meta.dirname, '..', 'e2e');
const files = readdirSync(root, { recursive: true, encoding: 'utf8' });
const specs = files.filter((file) => file.endsWith('.ts') && file.toLowerCase().endsWith('.spec.ts'));

function assignments(input: string[], directory = root): (file: string) => (string | undefined)[] {
  const projects = browserProjects(directory, input);
  return (file: string): (string | undefined)[] =>
    projects
      .filter(
        ({ testMatch }) =>
          Array.isArray(testMatch) &&
          testMatch.some((rule) => rule instanceof RegExp && rule.test(join(directory, file))),
      )
      .map(({ name }) => name);
}

test('each engine keeps its device, exclusions and exact suite inventory', () => {
  const engines = ['chromium', 'firefox', 'webkit'];

  const projects = browserProjects(root, files);
  const assigned = assignments(files);

  expect(projects.map(({ name }) => name)).toEqual(
    Array.from({ length: 12 }, (_, i) => engines.map((engine) => engine + '-' + String(i + 1))).flat(),
  );
  for (const project of projects) {
    if (project.name?.startsWith('chromium-')) {
      expect(project.use).toEqual(devices['Desktop Chrome']);
      expect(project.grepInvert).toBeUndefined();
    } else if (project.name?.startsWith('firefox-')) {
      expect(project.use).toEqual(devices['Desktop Firefox']);
      expect(project.grepInvert).toEqual(/@coarse-pointer|@permission-change|@permission-refusal|@headless-audio/);
    } else {
      expect(project.use).toEqual(devices['Desktop Safari']);
      expect(project.grepInvert).toEqual(/@synthetic-media|@permission-change|@permission-refusal|@headless-audio/);
    }
  }
  for (const file of specs) {
    const expected =
      !file.endsWith('.spec.ts') ||
      [
        'session-transport.spec.ts',
        'api-contracts.spec.ts',
        'realtime-contract.spec.ts',
        'push-device.spec.ts',
        'push-device-denied.spec.ts',
      ].includes(basename(file))
        ? ['chromium']
        : engines;
    expect(
      assigned(file).map((name) => name?.split('-')[0]),
      file,
    ).toEqual(expected);
  }
});

test('adding nested specs preserves existing projects and matches literal paths', () => {
  const nested = ['a.[1]/x+.spec.ts', 'b/x+.spec.ts', 'a/api-contracts.spec.ts', 'a$/x.spec.ts', 'case.SPEC.ts'];

  const before = assignments(files);
  const after = assignments([...files, ...nested, 'helper.ts'].reverse());
  const special = assignments(nested, join(root, 'checkout$'));

  expect(special('a$/x.spec.ts')).toHaveLength(3);
  expect(after('case.SPEC.ts')).toEqual([expect.stringMatching(/^chromium-/)]);
  for (const file of specs) expect(after(file), file).toEqual(before(file));
  expect(after('a.[1]/x+.spec.ts')).toHaveLength(3);
  expect(after('b/x+.spec.ts')).toHaveLength(3);
  expect(after('a/api-contracts.spec.ts')).toEqual([expect.stringMatching(/^chromium-/)]);
  for (const file of ['helper.ts', 'x+.spec.ts', 'aa1/xx.spec.ts', 'c/x+.spec.ts', 'a.[1]/x+.spec.ts.bak'])
    expect(after(file)).toEqual([]);
});
