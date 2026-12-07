import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, test } from 'vitest';

import {
  componentRootClass,
  exportedClass,
  missingChevron,
  missingSharedClass,
  missingWrapper,
  selectViolations,
  selectsUnder,
  violationsUnder,
} from './select-chevron.ts';

const sourceRoot = resolve(import.meta.dirname, '../src');
const form = readFileSync(resolve(sourceRoot, 'components/ui/Form.tsx'), 'utf8');

const sharedSelect = `
  <label htmlFor={id}>{label}</label>
  <div className="relative w-full tablet:w-64">
    <select
      id={id}
      value={value}
      onChange={(event): void => {
        choose(event.target.value > '' ? event.target.value : fallback);
      }}
      className={selectClass}
    >
      {options}
    </select>
    <SelectChevron />
  </div>
`;

const nativeArrow = `
  <label className="flex min-w-0 flex-col gap-1 text-small">
    {label}
    <select
      value={value}
      className="min-h-11 min-w-0 rounded-md border border-border bg-surface px-3 text-text"
      onChange={(event): void => {
        choose(event.currentTarget.value);
      }}
    >
      {options}
    </select>
  </label>
`;

const withoutChevron = `
  <span className="relative">
    <select className={selectClass} onChange={(event) => choose(event.target.value)}>
      {options}
    </select>
  </span>
`;

const withoutWrapper = `
  <div className="flex flex-col">
    <select className={selectClass}>{options}</select>
    <SelectChevron />
  </div>
`;

describe('the select rule', () => {
  test('accepts a select drawn with the shared class and chevron inside a relative wrapper', () => {
    const source = sharedSelect;

    const violations = selectViolations(source);

    expect(violations).toEqual([]);
  });

  test('refuses a select with its own classes and the native arrow', () => {
    const source = nativeArrow;

    const violations = selectViolations(source);

    expect(violations).toEqual([
      `line 4: the select ${missingSharedClass}`,
      `line 4: the select ${missingChevron}`,
      `line 4: the select ${missingWrapper}`,
    ]);
  });

  test('refuses a select with no chevron after it', () => {
    const source = withoutChevron;

    const violations = selectViolations(source);

    expect(violations).toEqual([`line 3: the select ${missingChevron}`]);
  });

  test('refuses a select whose wrapper is not positioned for the chevron', () => {
    const source = withoutWrapper;

    const violations = selectViolations(source);

    expect(violations).toEqual([`line 3: the select ${missingWrapper}`]);
  });
});

describe('every select under frontend/src', () => {
  test('finds the selects it checks', () => {
    const root = sourceRoot;

    const count = selectsUnder(root);

    expect(count).toBeGreaterThan(0);
  });

  test('uses the shared select class and the shared chevron inside a relative wrapper', () => {
    const root = sourceRoot;

    const violations = violationsUnder(root);

    expect(violations).toEqual([]);
  });
});

describe('the shared select pieces in Form.tsx', () => {
  test('selectClass hides the native arrow and keeps the start and end padding around the chevron', () => {
    const source = form;

    const classes = exportedClass(source, 'selectClass');

    expect(classes).toEqual(expect.arrayContaining(['appearance-none', 'pl-3', 'pr-9', 'w-full']));
  });

  test('SelectChevron sits 12 px from the end edge and lets clicks reach the select', () => {
    const source = form;

    const classes = componentRootClass(source, 'SelectChevron');

    expect(classes).toEqual(expect.arrayContaining(['absolute', 'right-3', 'pointer-events-none']));
  });
});
