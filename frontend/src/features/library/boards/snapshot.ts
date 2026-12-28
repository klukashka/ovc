interface StrokePoint {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
}

interface StrokeSegment {
  readonly type: 'free' | 'straight';
  readonly points: readonly StrokePoint[];
}

export interface BoardShape {
  readonly id: string;
  readonly type: 'text' | 'geo' | 'draw';
  readonly typeName: 'shape';
  readonly parentId: string;
  readonly index: string;
  readonly x: number;
  readonly y: number;
  readonly rotation: number;
  readonly opacity: number;
  readonly isLocked: boolean;
  readonly meta: Readonly<Record<string, never>>;
  readonly props: {
    readonly color: string;
    readonly text?: string;
    readonly w?: number;
    readonly h?: number;
    readonly geo?: string;
    readonly fill?: string;
    readonly size?: string;
    readonly segments?: readonly StrokeSegment[];
    readonly [key: string]: unknown;
  };
}

export interface BoardPageData {
  readonly content: {
    readonly shapes: readonly BoardShape[];
    readonly rootShapeIds: readonly string[];
    readonly assets: readonly [];
  };
}

export interface BoardSnapshot {
  readonly version: 1;
  readonly pages: readonly BoardPageData[];
}

const maxPages = 32;
const maxShapes = 3000;
export const maxMarksPerStroke = 1500;

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function coordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1e9;
}

function isPoint(value: unknown): value is StrokePoint {
  return object(value) && coordinate(value.x) && coordinate(value.y) && (value.z === undefined || coordinate(value.z));
}

function isSegment(value: unknown): value is StrokeSegment {
  return (
    object(value) &&
    (value.type === 'free' || value.type === 'straight') &&
    Array.isArray(value.points) &&
    value.points.every(isPoint)
  );
}

function isShape(value: unknown): value is BoardShape {
  if (
    !object(value) ||
    !object(value.props) ||
    typeof value.props.color !== 'string' ||
    value.typeName !== 'shape' ||
    typeof value.id !== 'string' ||
    typeof value.parentId !== 'string' ||
    typeof value.index !== 'string' ||
    !coordinate(value.x) ||
    !coordinate(value.y) ||
    !coordinate(value.rotation) ||
    !coordinate(value.opacity) ||
    typeof value.isLocked !== 'boolean' ||
    !object(value.meta) ||
    Object.keys(value.meta).length !== 0
  ) {
    return false;
  }
  switch (value.type) {
    case 'text':
      return typeof value.props.text === 'string' && coordinate(value.props.w);
    case 'geo':
      return (
        typeof value.props.text === 'string' &&
        typeof value.props.geo === 'string' &&
        coordinate(value.props.w) &&
        coordinate(value.props.h)
      );
    case 'draw':
      return Array.isArray(value.props.segments) && value.props.segments.every(isSegment);
    default:
      return false;
  }
}

function isBoardPage(value: unknown): value is BoardPageData {
  if (!object(value) || !object(value.content)) return false;
  const { shapes, rootShapeIds, assets } = value.content;
  return (
    Array.isArray(assets) &&
    assets.length === 0 &&
    Array.isArray(shapes) &&
    shapes.length <= maxShapes &&
    shapes.every(isShape) &&
    Array.isArray(rootShapeIds) &&
    rootShapeIds.length === shapes.length &&
    rootShapeIds.every((id: unknown) => typeof id === 'string')
  );
}

export function parseSnapshot(value: unknown): BoardSnapshot | null {
  if (!object(value) || value.version !== 1 || !Array.isArray(value.pages)) return null;
  const pages: readonly unknown[] = value.pages;
  if (pages.length === 0 || pages.length > maxPages || !pages.every(isBoardPage)) return null;
  if (pages.reduce((count, page) => count + page.content.shapes.length, 0) > maxShapes) return null;
  return { version: 1, pages };
}

export function addPage(snapshot: BoardSnapshot): BoardSnapshot {
  if (snapshot.pages.length >= maxPages) return snapshot;
  return { version: 1, pages: [...snapshot.pages, { content: { shapes: [], rootShapeIds: [], assets: [] } }] };
}

export function withShapes(snapshot: BoardSnapshot, page: number, shapes: readonly BoardShape[]): BoardSnapshot {
  const otherShapes = snapshot.pages.reduce(
    (count, current, index) => count + (index === page ? 0 : current.content.shapes.length),
    0,
  );
  if (otherShapes + shapes.length > maxShapes) return snapshot;
  return {
    version: 1,
    pages: snapshot.pages.map((original, index) =>
      index === page ? { content: { shapes, rootShapeIds: shapes.map(({ id }) => id), assets: [] } } : original,
    ),
  };
}

export type DrawTool = 'select' | 'pen' | 'text' | 'rectangle' | 'ellipse';

export function newShape(
  shapes: readonly BoardShape[],
  tool: Exclude<DrawTool, 'select'>,
  at: StrokePoint,
  text: string,
): BoardShape {
  const lastIndex = shapes.reduce((last, shape) => (shape.index > last ? shape.index : last), 'a0');
  const base = {
    id: `shape:${crypto.randomUUID()}`,
    typeName: 'shape' as const,
    parentId: shapes[0]?.parentId ?? 'page:ovc-whiteboard',
    index: `${lastIndex}V`,
    x: at.x,
    y: at.y,
    rotation: 0,
    opacity: 1,
    isLocked: false,
    meta: {},
  };
  const color = 'black';
  const size = 'm';
  const font = 'draw';
  const align = 'start';
  if (tool === 'pen') {
    return {
      ...base,
      type: 'draw',
      props: {
        color,
        size,
        fill: 'none',
        dash: 'draw',
        segments: [{ type: 'free', points: [{ x: 0, y: 0, z: 0.5 }] }],
        isComplete: true,
        isClosed: false,
        isPen: false,
      },
    };
  }
  if (tool === 'text') {
    return { ...base, type: 'text', props: { color, size, font, align, w: 140, text, scale: 1, autoSize: true } };
  }
  return {
    ...base,
    type: 'geo',
    props: {
      geo: tool,
      color,
      labelColor: color,
      fill: 'none',
      dash: 'draw',
      size,
      font,
      align: 'middle',
      verticalAlign: 'middle',
      url: '',
      w: 160,
      h: 90,
      growY: 0,
      text: '',
    },
  };
}
