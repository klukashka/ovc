import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

export const missingSharedClass = 'does not use className={selectClass}';
export const missingChevron = 'is not followed by <SelectChevron />';
export const missingWrapper = 'is not the first child of a relative wrapper';

const sharedClass = 'className={selectClass}';
const chevron = '<SelectChevron />';
const selectClosing = '</select>';
const selectOpening = /<select\b/g;
const wrapperOpening = /^<(?:div|span)\b[\s\S]*?\bclassName="([^"]*)"[\s\S]*>$/;
const quotes: ReadonlySet<string> = new Set(['"', "'", '`']);

function openingTagEnd(source: string, start: number): number {
  let depth = 0;
  let quote = '';
  for (let index = start; index < source.length; index += 1) {
    const character = source.charAt(index);
    if (quote !== '') {
      quote = character === quote ? '' : quote;
    } else if (quotes.has(character)) {
      quote = character;
    } else if (character === '{') {
      depth += 1;
    } else if (character === '}') {
      depth -= 1;
    } else if (character === '>' && depth === 0) {
      return index;
    }
  }
  throw new Error(`the select at offset ${String(start)} has no end to its opening tag`);
}

function closingEnd(source: string, tagEnd: number): number {
  if (source.charAt(tagEnd - 1) === '/') {
    return tagEnd + 1;
  }
  const closing = source.indexOf(selectClosing, tagEnd);
  if (closing < 0) {
    throw new Error(`the select ending its opening tag at offset ${String(tagEnd)} is never closed`);
  }
  return closing + selectClosing.length;
}

function hasRelativeWrapper(before: string): boolean {
  const trimmed = before.trimEnd();
  const opening = trimmed.slice(trimmed.lastIndexOf('<'));
  const classes = wrapperOpening.exec(opening)?.[1];
  return !opening.endsWith('/>') && classes?.split(/\s+/).includes('relative') === true;
}

function lineOf(source: string, offset: number): number {
  return source.slice(0, offset).split('\n').length;
}

export function selectCount(source: string): number {
  return [...source.matchAll(selectOpening)].length;
}

export function selectViolations(source: string): string[] {
  return [...source.matchAll(selectOpening)].flatMap((match) => {
    const tagEnd = openingTagEnd(source, match.index);
    const tag = source.slice(match.index, tagEnd + 1);
    const after = source.slice(closingEnd(source, tagEnd)).trimStart();
    const problems = [
      ...(tag.includes(sharedClass) ? [] : [missingSharedClass]),
      ...(after.startsWith(chevron) ? [] : [missingChevron]),
      ...(hasRelativeWrapper(source.slice(0, match.index)) ? [] : [missingWrapper]),
    ];
    return problems.map((problem) => `line ${String(lineOf(source, match.index))}: the select ${problem}`);
  });
}

export function componentFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return componentFiles(path);
    }
    return entry.name.endsWith('.tsx') ? [path] : [];
  });
}

export function violationsUnder(root: string): string[] {
  return componentFiles(root).flatMap((path) =>
    selectViolations(readFileSync(path, 'utf8')).map((violation) => `${relative(root, path)} ${violation}`),
  );
}

export function selectsUnder(root: string): number {
  return componentFiles(root).reduce((total, path) => total + selectCount(readFileSync(path, 'utf8')), 0);
}

export function exportedClass(source: string, name: string): string[] {
  const value = new RegExp(`export const ${name} =\\s*'([^']*)'`).exec(source)?.[1];
  if (value === undefined) {
    throw new Error(`no exported class string named ${name}`);
  }
  return value.split(/\s+/);
}

export function componentRootClass(source: string, name: string): string[] {
  const start = source.indexOf(`export function ${name}(`);
  if (start < 0) {
    throw new Error(`no exported component named ${name}`);
  }
  const value = /className="([^"]*)"/.exec(source.slice(start))?.[1];
  if (value === undefined) {
    throw new Error(`the component ${name} has no literal className`);
  }
  return value.split(/\s+/);
}
