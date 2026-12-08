import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, test } from 'vitest';

const sourceRoot = resolve(import.meta.dirname, '../..');
const sharedFormModule = join(sourceRoot, 'components', 'ui', 'Form.tsx');
const retiredClassImport = /import\s+(?:type\s+)?\{[^}]*\btextButtonClass\b[^}]*\}\s*from/;

function sourceFiles(directory: string): readonly string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry): readonly string[] => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(path);
    }
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function importersOfRetiredClass(files: readonly string[]): readonly string[] {
  return files.filter((file): boolean => retiredClassImport.test(readFileSync(file, 'utf8')));
}

describe('action classes', () => {
  test('no source file imports the retired text-button class', () => {
    const files = sourceFiles(sourceRoot);

    const importers = importersOfRetiredClass(files);

    expect(files).toContain(sharedFormModule);
    expect(importers).toEqual([]);
  });
});
