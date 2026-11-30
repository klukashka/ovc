import ts from 'typescript';

export interface ClassUse {
  readonly token: string;
  readonly file: string;
}

function isClassNameAttribute(node: ts.Node): node is ts.JsxAttribute {
  return ts.isJsxAttribute(node) && ts.isIdentifier(node.name) && node.name.text === 'className';
}

interface Collected {
  readonly tokens: string[];
  readonly joined: string[];
}

function splitTokens(text: string, openStart: boolean, openEnd: boolean, into: Collected): void {
  const tokens = text.split(/\s+/).filter((token) => token !== '');
  const startsCut = openStart && !/^\s/.test(text);
  const endsCut = openEnd && !/\s$/.test(text);
  tokens.forEach((token, index) => {
    if ((startsCut && index === 0) || (endsCut && index === tokens.length - 1)) {
      into.joined.push(token);
    } else {
      into.tokens.push(token);
    }
  });
}

function templateTokens(template: ts.TemplateExpression, into: Collected): void {
  splitTokens(template.head.text, false, true, into);
  template.templateSpans.forEach((span, index) => {
    const last = index === template.templateSpans.length - 1;
    splitTokens(span.literal.text, true, !last, into);
  });
}

const comparisonOperators: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
  ts.SyntaxKind.InstanceOfKeyword,
  ts.SyntaxKind.InKeyword,
]);

function isComparison(node: ts.Node): boolean {
  return ts.isBinaryExpression(node) && comparisonOperators.has(node.operatorToken.kind);
}

function collect(node: ts.Node, checker: ts.TypeChecker, visited: Set<ts.Node>, into: Collected): void {
  if (visited.has(node)) {
    return;
  }
  visited.add(node);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    splitTokens(node.text, false, false, into);
    return;
  }
  if (ts.isTemplateExpression(node)) {
    templateTokens(node, into);
    for (const span of node.templateSpans) {
      collect(span.expression, checker, visited, into);
    }
    return;
  }
  if (ts.isCallExpression(node) || isComparison(node)) {
    return;
  }
  if (ts.isConditionalExpression(node)) {
    collect(node.whenTrue, checker, visited, into);
    collect(node.whenFalse, checker, visited, into);
    return;
  }
  if (ts.isIdentifier(node)) {
    const found = checker.getSymbolAtLocation(node);
    const symbol =
      found !== undefined && (found.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(found) : found;
    for (const declaration of symbol?.declarations ?? []) {
      if (ts.isVariableDeclaration(declaration) && declaration.initializer !== undefined) {
        collect(declaration.initializer, checker, visited, into);
      }
    }
    return;
  }
  if (ts.isElementAccessExpression(node)) {
    collect(node.expression, checker, visited, into);
    return;
  }
  if (ts.isShorthandPropertyAssignment(node)) {
    for (const declaration of checker.getShorthandAssignmentValueSymbol(node)?.declarations ?? []) {
      if (ts.isVariableDeclaration(declaration) && declaration.initializer !== undefined) {
        collect(declaration.initializer, checker, visited, into);
      }
    }
    return;
  }
  if (ts.isPropertyAssignment(node)) {
    collect(node.initializer, checker, visited, into);
    return;
  }
  ts.forEachChild(node, (child) => {
    collect(child, checker, visited, into);
  });
}

export interface ClassCollection {
  readonly uses: ClassUse[];
  readonly joined: ClassUse[];
}

export function collectClasses(program: ts.Program, files: readonly string[]): ClassCollection {
  const checker = program.getTypeChecker();
  const collection: ClassCollection = { uses: [], joined: [] };
  for (const file of files) {
    const source = program.getSourceFile(file);
    if (source === undefined) {
      throw new Error(`${file} is not part of the program`);
    }
    const visit = (node: ts.Node): void => {
      if (isClassNameAttribute(node) && node.initializer !== undefined) {
        const into: Collected = { tokens: [], joined: [] };
        collect(node.initializer, checker, new Set(), into);
        collection.uses.push(...into.tokens.map((token) => ({ token, file })));
        collection.joined.push(...into.joined.map((token) => ({ token, file })));
        return;
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return collection;
}

export function classUses(program: ts.Program, files: readonly string[]): ClassUse[] {
  return collectClasses(program, files).uses;
}

function escapedSelector(token: string): string {
  const escaped = token.replace(/[^A-Za-z0-9_-]/g, (character) => `\\${character}`);
  return escaped.replace(/^(-?)([0-9])/, (_match, dash: string, digit: string) => `${dash}\\3${digit} `);
}

export function hasSelector(token: string, css: string): boolean {
  const selector = `.${escapedSelector(token)}`;
  let from = css.indexOf(selector);
  while (from !== -1) {
    const next = css.charAt(from + selector.length);
    if (!/[A-Za-z0-9_\\-]/.test(next)) {
      return true;
    }
    from = css.indexOf(selector, from + 1);
  }
  return false;
}

export function missingClasses(uses: readonly ClassUse[], css: string): ClassUse[] {
  const seen = new Set<string>();
  return uses.filter((use) => {
    const key = `${use.file}\u0000${use.token}`;
    if (seen.has(key) || hasSelector(use.token, css)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

export interface UnderlineRules {
  readonly runningText: ReadonlySet<string>;
  readonly pending: ReadonlySet<string>;
}

export type UnderlineProblemKind = 'underlined' | 'textDecoration' | 'stalePending';

export interface UnderlineProblem {
  readonly file: string;
  readonly token: string;
  readonly kind: UnderlineProblemKind;
}

const hoverOnlyUnderline = 'hover:underline';

function underlinedAtRest(token: string): boolean {
  return token !== hoverOnlyUnderline && (token === 'underline' || token.endsWith(':underline'));
}

function arbitraryTextDecoration(token: string): boolean {
  return token.includes('text-decoration');
}

export function underlineProblems(uses: readonly ClassUse[], rules: UnderlineRules): UnderlineProblem[] {
  const problems: UnderlineProblem[] = [];
  const seen = new Set<string>();
  const underlinedFiles = new Set<string>();
  const report = (problem: UnderlineProblem): void => {
    const key = `${problem.file}\u0000${problem.token}\u0000${problem.kind}`;
    if (!seen.has(key)) {
      seen.add(key);
      problems.push(problem);
    }
  };
  for (const use of uses) {
    if (arbitraryTextDecoration(use.token)) {
      report({ file: use.file, token: use.token, kind: 'textDecoration' });
    } else if (underlinedAtRest(use.token)) {
      underlinedFiles.add(use.file);
      if (!rules.runningText.has(use.file) && !rules.pending.has(use.file)) {
        report({ file: use.file, token: use.token, kind: 'underlined' });
      }
    }
  }
  for (const file of rules.pending) {
    if (!underlinedFiles.has(file)) {
      report({ file, token: 'underline', kind: 'stalePending' });
    }
  }
  return problems;
}
