export type ElementWidth = number | 'unmeasured';

declare const panelWidth: unique symbol;
export type PanelWidth = number & { readonly [panelWidth]: true };

export interface WidthBounds {
  readonly min: number;
  readonly max: number;
  readonly default: number;
}

export const sidebarBounds: WidthBounds = { min: 200, max: 320, default: 232 };
export const chatListBounds: WidthBounds = { min: 280, max: 480, default: 340 };

export function boundedWidth(value: number, bounds: WidthBounds): PanelWidth {
  if (!Number.isFinite(value)) throw new Error('invalid_panel_width');
  return Math.max(bounds.min, Math.min(bounds.max, Math.round(value))) as PanelWidth;
}

export function parsedWidth(value: string | null, bounds: WidthBounds): PanelWidth {
  if (value !== null && value.length <= 3 && /^[1-9][0-9]{2}$/.test(value)) {
    const width = Number(value);
    if (width >= bounds.min && width <= bounds.max) return boundedWidth(width, bounds);
  }
  return boundedWidth(bounds.default, bounds);
}

export function serializedWidth(width: PanelWidth, bounds: WidthBounds): string {
  if (!Number.isInteger(width) || width < bounds.min || width > bounds.max) throw new Error('invalid_panel_width');
  return String(width);
}

export function steppedWidth(width: number, step: number, bounds: WidthBounds): PanelWidth {
  return boundedWidth(width + step, bounds);
}

export function effectiveListWidth(saved: PanelWidth, available: ElementWidth): PanelWidth {
  return boundedWidth(
    available === 'unmeasured' ? saved : Math.min(saved, Math.floor(available - 480)),
    chatListBounds,
  );
}

export function paneLayout(available: ElementWidth, phone: boolean): 'one' | 'two' {
  return !phone && (available === 'unmeasured' || available >= 760) ? 'two' : 'one';
}

export const paneLayoutCases = [
  { width: 823, available: 759, phone: false, panes: 'one' },
  { width: 824, available: 760, phone: false, panes: 'two' },
] as const;
