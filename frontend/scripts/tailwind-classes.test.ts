import ts from 'typescript';
import { describe, expect, test } from 'vitest';

import { classUses, collectClasses, hasSelector, missingClasses, underlineProblems } from './tailwind-classes.ts';

const fileName = '/fixture/Component.tsx';
const sharedName = '/fixture/shared.ts';

function compile(source: string, shared = ''): ts.Program {
  const files = new Map([
    [fileName, source],
    [sharedName, shared],
  ]);
  const options: ts.CompilerOptions = {
    jsx: ts.JsxEmit.Preserve,
    noLib: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
  };
  const host = ts.createCompilerHost(options);
  const original = host.getSourceFile.bind(host);
  host.getSourceFile = (
    name: string,
    version: ts.ScriptTarget | ts.CreateSourceFileOptions,
  ): ts.SourceFile | undefined => {
    const text = files.get(name);
    return text === undefined
      ? original(name, version)
      : ts.createSourceFile(name, text, version, true, ts.ScriptKind.TSX);
  };
  host.fileExists = (name: string): boolean => files.has(name);
  host.readFile = (name: string): string | undefined => files.get(name);
  host.directoryExists = (name: string): boolean => name === '/fixture' || name === '/';
  return ts.createProgram([fileName, sharedName], options, host);
}

function tokens(source: string, shared = ''): string[] {
  return classUses(compile(source, shared), [fileName]).map((use) => use.token);
}

describe('Tailwind class check', () => {
  test('collects literal, template, conditional and constant class names', () => {
    const source = [
      "const button = 'rounded-sm px-2';",
      "const tone = { ok: 'text-ok', bad: 'text-bad' };",
      "const picked = 'not-a-class';",
      "const strong = 'font-bold';",
      'const weights = { strong };',
      'export function Component(props: { on: boolean; state: "ok" | "bad" }) {',
      '  return (',
      '    <div className="flex gap-2">',
      '      <span className={`items-center ${tone[picked]} pl-${props.on ? 1 : 2} end`} />',
      "      <b className={props.on ? 'font-medium' : 'font-normal'} />",
      '      <i className={button} />',
      '      <em className={weights[picked]} />',
      '    </div>',
      '  );',
      '}',
    ].join('\n');

    const found = tokens(source);

    expect(found).toEqual(
      expect.arrayContaining([
        'flex',
        'gap-2',
        'items-center',
        'end',
        'text-ok',
        'text-bad',
        'font-medium',
        'font-normal',
        'rounded-sm',
        'px-2',
        'font-bold',
      ]),
    );
    expect(found).not.toContain('pl-');
    expect(found).not.toContain('not-a-class');
  });

  test('follows constants imported from another module and skips call arguments', () => {
    const shared = "export const card = 'rounded-sm shadow-card';";
    const source = [
      "import { card } from './shared';",
      'declare function label(key: string): string;',
      'export function Component() {',
      "  return <div className={card}><span className={label('page.title')} /></div>;",
      '}',
    ].join('\n');

    const found = tokens(source, shared);

    expect(found).toEqual(['rounded-sm', 'shadow-card']);
  });

  test('takes no class names from the condition of a conditional', () => {
    const source = [
      'export function Component(props: { on: boolean }) {',
      "  return <div className={props.on && 'condition-word' ? 'font-bold' : 'font-normal'} />;",
      '}',
    ].join('\n');

    const found = tokens(source);

    expect(found).toEqual(['font-bold', 'font-normal']);
  });

  test('takes no class names from a comparison reached through a constant', () => {
    const source = [
      'export function Component(props: { panes: string }) {',
      "  const edge = props.panes === 'two-panes' && 'border-r';",
      '  return <div className={edge} />;',
      '}',
    ].join('\n');

    const found = tokens(source);

    expect(found).toEqual(['border-r']);
  });

  test('collects the class names of both branches of a conditional on a compared constant', () => {
    const source = [
      'export function Component(props: { panes: string }) {',
      "  const two = props.panes === 'two';",
      "  return <div className={`flex ${two ? 'border-r' : 'border-l'}`} />;",
      '}',
    ].join('\n');

    const found = tokens(source);

    expect(found).toEqual(['flex', 'border-r', 'border-l']);
  });

  test('reports a class with no CSS written in a branch of a conditional', () => {
    const source = [
      'export function Component(props: { on: boolean }) {',
      "  return <div className={props.on ? 'flex' : 'no-such-class'} />;",
      '}',
    ].join('\n');
    const uses = classUses(compile(source), [fileName]);

    const missing = missingClasses(uses, '.flex{display:flex}');

    expect(missing).toEqual([{ token: 'no-such-class', file: fileName }]);
  });

  test('matches Tailwind escaping and refuses prefixes of longer classes', () => {
    const css =
      '.flex-col{display:flex}.desktop\\:pointer-fine\\:min-h-10{min-height:2.5rem}.p-0\\.5{padding:2px}.pl-\\(--x\\){padding:1px}.\\32 xl\\:p-1{padding:3px}';

    const found = ['desktop:pointer-fine:min-h-10', 'p-0.5', 'pl-(--x)', '2xl:p-1', 'flex'].map((token) =>
      hasSelector(token, css),
    );

    expect(found).toEqual([true, true, true, true, false]);
  });

  test('reports each class with no CSS once per file', () => {
    const uses = [
      { token: 'flex', file: 'a.tsx' },
      { token: 'no-such-class', file: 'a.tsx' },
      { token: 'no-such-class', file: 'a.tsx' },
    ];

    const missing = missingClasses(uses, '.flex{display:flex}');

    expect(missing).toEqual([{ token: 'no-such-class', file: 'a.tsx' }]);
  });
});

function joinedFragments(source: string): string[] {
  return collectClasses(compile(source), [fileName]).joined.map((use) => use.token);
}

function componentWithClassName(expression: string): string {
  return [
    'export function Component(props: { on: boolean; size: number }) {',
    `  return <div className={${expression}} />;`,
    '}',
  ].join('\n');
}

describe('joined fragments of the class check', () => {
  test('a class written right before a template expression is reported as joined', () => {
    const source = componentWithClassName("`flex pt-3${props.on ? ' pb-2' : ''}`");

    const joined = joinedFragments(source);

    expect(joined).toEqual(['pt-3']);
  });

  test('text written right after a template expression is reported as joined', () => {
    const source = componentWithClassName("`flex ${props.on ? 'pb' : 'pt'}-2 gap-1`");

    const joined = joinedFragments(source);

    expect(joined).toEqual(['-2']);
  });

  test('a class name built from a fragment and a value is reported as joined', () => {
    const source = componentWithClassName('`items-center pl-${props.size}`');

    const joined = joinedFragments(source);

    expect(joined).toEqual(['pl-']);
  });

  test('classes separated from template expressions by spaces are collected and none is joined', () => {
    const source = componentWithClassName("`flex pt-3 ${props.on ? 'pb-2' : ''} gap-1`");

    const collection = collectClasses(compile(source), [fileName]);

    expect(collection.uses.map((use) => use.token)).toEqual(expect.arrayContaining(['flex', 'pt-3', 'pb-2', 'gap-1']));
    expect(collection.joined).toEqual([]);
  });
});

const noRules = { runningText: new Set<string>(), pending: new Set<string>() };

describe('underline rule of the class check', () => {
  test('an underline class outside the allowlist fails the class check', () => {
    const uses = [{ token: 'underline', file: 'src/features/a/Page.tsx' }];

    const problems = underlineProblems(uses, noRules);

    expect(problems).toEqual([{ file: 'src/features/a/Page.tsx', token: 'underline', kind: 'underlined' }]);
  });

  test('an underline class behind a variant other than hover fails the class check', () => {
    const uses = [{ token: 'focus-visible:underline', file: 'src/features/a/Page.tsx' }];

    const problems = underlineProblems(uses, noRules);

    expect(problems.map((problem) => problem.kind)).toEqual(['underlined']);
  });

  test('an underline class in a running-text file passes the class check', () => {
    const uses = [{ token: 'underline', file: 'src/lib/markdown/Markdown.tsx' }];

    const problems = underlineProblems(uses, {
      runningText: new Set(['src/lib/markdown/Markdown.tsx']),
      pending: new Set<string>(),
    });

    expect(problems).toEqual([]);
  });

  test('a hover underline, an underline offset and no-underline pass the class check', () => {
    const file = 'src/components/ui/DataTable.tsx';
    const uses = [
      { token: 'hover:underline', file },
      { token: 'underline-offset-2', file },
      { token: 'aria-disabled:no-underline', file },
    ];

    const problems = underlineProblems(uses, noRules);

    expect(problems).toEqual([]);
  });

  test('a pending file that no longer underlines anything is reported as stale', () => {
    const uses = [{ token: 'hover:underline', file: 'src/features/a/Page.tsx' }];

    const problems = underlineProblems(uses, {
      runningText: new Set<string>(),
      pending: new Set(['src/features/a/Page.tsx']),
    });

    expect(problems).toEqual([{ file: 'src/features/a/Page.tsx', token: 'underline', kind: 'stalePending' }]);
  });

  test('an arbitrary text decoration fails even in a running-text file', () => {
    const uses = [{ token: '[text-decoration:underline]', file: 'src/lib/markdown/Markdown.tsx' }];

    const problems = underlineProblems(uses, {
      runningText: new Set(['src/lib/markdown/Markdown.tsx']),
      pending: new Set<string>(),
    });

    expect(problems.map((problem) => problem.kind)).toEqual(['textDecoration']);
  });

  test('missing classes and underline problems are found independently of each other', () => {
    const uses = [{ token: 'no-such-class', file: 'src/features/a/Page.tsx' }];

    const checked = {
      missing: missingClasses(uses, '.flex{display:flex}'),
      underlines: underlineProblems(uses, noRules),
    };

    expect(checked).toEqual({ missing: uses, underlines: [] });
  });
});
