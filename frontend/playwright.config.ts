import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { defineConfig } from '@playwright/test';

import { resolveRunOutput, runOutputVariable } from './e2e/run-output.ts';
import { browserProjects } from './scripts/spec-groups.ts';

const testDir = join(import.meta.dirname, 'e2e');
const runOutput = resolveRunOutput(import.meta.dirname, process.env[runOutputVariable], process.pid);
process.env[runOutputVariable] = runOutput;

export default defineConfig({
  testDir,
  testMatch: '**/*.spec.ts',
  outputDir: runOutput,
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  use: {
    trace: 'retain-on-failure',
    ignoreHTTPSErrors: true,
  },
  projects: browserProjects(testDir, readdirSync(testDir, { recursive: true, encoding: 'utf8' })),
});
