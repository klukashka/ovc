import { describe, expect, test } from 'vitest';

import {
  boundedWidth,
  chatListBounds,
  effectiveListWidth,
  paneLayout,
  paneLayoutCases,
  parsedWidth,
  serializedWidth,
  sidebarBounds,
  steppedWidth,
} from './panelWidths.ts';

describe('panel widths', (): void => {
  test.each([
    '',
    '0232',
    '232px',
    ' 232',
    '232.0',
    '2e2',
    '-232',
    'NaN',
    'Infinity',
    '199',
    '321',
    'x'.repeat(4_000_000),
    null,
  ])('a stored width outside the form or the range reads as the default: %#', (stored): void => {
    const bounds = sidebarBounds;

    const result = parsedWidth(stored, bounds);

    expect(result).toBe(232);
  });
  test('a stored width inside the range reads as that width', (): void => {
    const stored = '280';

    const result = parsedWidth(stored, sidebarBounds);

    expect(result).toBe(280);
  });
  test('every serialized width of both ranges matches the read form and reads back unchanged', (): void => {
    const cases = [sidebarBounds, chatListBounds].flatMap(
      (bounds): { readonly bounds: typeof bounds; readonly value: number }[] =>
        Array.from(
          { length: bounds.max - bounds.min + 1 },
          (_, index): { readonly bounds: typeof bounds; readonly value: number } => ({
            bounds,
            value: bounds.min + index,
          }),
        ),
    );

    const results = cases.map(
      ({ bounds, value }): { readonly text: string; readonly read: number; readonly value: number } => {
        const text = serializedWidth(boundedWidth(value, bounds), bounds);
        return { text, read: parsedWidth(text, bounds), value };
      },
    );

    for (const result of results) {
      expect(result.text).toMatch(/^[1-9][0-9]{2}$/);
      expect(result.read).toBe(result.value);
    }
  });
  test('serializing a width outside its range throws', (): void => {
    const width = boundedWidth(480, chatListBounds);

    const serialize = (): string => serializedWidth(width, sidebarBounds);

    expect(serialize).toThrow('invalid_panel_width');
  });
  test('a step past a limit stops at the limit', (): void => {
    const bounds = sidebarBounds;

    const results = [steppedWidth(310, 16, bounds), steppedWidth(200, -16, bounds)];

    expect(results).toEqual([320, 200]);
  });
  test('the effective chat list width never exceeds the available width minus 480 and never falls below 280', (): void => {
    const saved = boundedWidth(480, chatListBounds);

    const results = [700, 760, 800, 960, 1100].map((available): number => effectiveListWidth(saved, available));

    expect(results).toEqual([280, 280, 320, 480, 480]);
  });
  test.each(paneLayoutCases)(
    'the pane layout follows each shared case: $width',
    ({ available, phone, panes }): void => {
      const width = available;

      const result = paneLayout(width, phone);

      expect(result).toBe(panes);
    },
  );
  test('the unmeasured pane layout follows the frame', (): void => {
    const width = 'unmeasured';

    const results = [paneLayout(width, true), paneLayout(width, false)];

    expect(results).toEqual(['one', 'two']);
  });
});
