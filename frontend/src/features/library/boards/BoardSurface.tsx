import { type PointerEvent, type ReactElement, useMemo, useRef, useState } from 'react';

import { type BoardShape, type DrawTool, maxMarksPerStroke, newShape } from './snapshot.ts';

const colours: Readonly<Record<string, string>> = {
  black: 'var(--color-text)',
  grey: 'var(--color-text-muted)',
  white: '#ffffff',
  blue: '#2264b9',
  'light-blue': '#4a8ad9',
  green: '#28784f',
  'light-green': '#67a55e',
  red: '#c03939',
  'light-red': '#d66b60',
  orange: '#c26d26',
  yellow: '#b8860b',
  violet: '#7653ad',
  'light-violet': '#9979c8',
};

const fontSizes = new Map<string, number>([
  ['s', 18],
  ['m', 24],
  ['l', 34],
  ['xl', 44],
]);
const point = (event: PointerEvent<SVGSVGElement>): DOMPoint | null => {
  const matrix = event.currentTarget.getScreenCTM();
  return matrix === null ? null : new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
};

const visibleTextRows = 24;
const visibleSegments = 32;

function fitBoard(shapes: readonly BoardShape[]): string {
  if (shapes.length === 0) return '0 0 1200 680';
  const margin = 32;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const { x, y, rotation, props } of shapes) {
    const size = fontSizes.get(props.size ?? 'm') ?? 24;
    const radius = Math.max(props.w ?? 1, props.h ?? 1, size);
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    const include = (localX: number, localY: number): void => {
      const worldX = x + localX * cos - localY * sin;
      const worldY = y + localX * sin + localY * cos;
      left = Math.min(left, worldX);
      top = Math.min(top, worldY);
      right = Math.max(right, worldX);
      bottom = Math.max(bottom, worldY);
    };
    for (const dx of [-radius, radius]) {
      for (const dy of [-radius, radius]) include(dx, dy);
    }
    for (const segment of props.segments ?? []) {
      for (const point of segment.points) include(point.x, point.y);
    }
  }
  const width = Math.max(1200, right - left + 2 * margin);
  const height = Math.max(680, bottom - top + 2 * margin);
  const x = left >= margin && right <= 1200 - margin ? 0 : (left + right - width) / 2;
  const y = top >= margin && bottom <= 680 - margin ? 0 : (top + bottom - height) / 2;
  return [x, y, width, height].join(' ');
}

function ShapePicture({ shape, selected }: { readonly shape: BoardShape; readonly selected: boolean }): ReactElement {
  const { props } = shape;
  const color = Object.hasOwn(colours, props.color) ? colours[props.color] : colours.black;
  const fontSize = fontSizes.get(props.size ?? 'm') ?? 24;
  const lines = props.text?.split('\n', visibleTextRows) ?? [];
  const width = Math.max(props.w ?? 1, 1);
  const height = Math.max(props.h ?? lines.length * fontSize * 1.25, 1);
  const fill = props.fill === 'none' || props.fill === undefined ? 'transparent' : color;
  const paths = (props.segments ?? [])
    .slice(0, visibleSegments)
    .map(({ points }) => points.map(({ x, y }) => [x, y].join(',')).join(' '));
  const stroke =
    paths.length > 0
      ? paths.map((points, index) => (
          <polyline
            key={index}
            points={points}
            fill="none"
            stroke={color}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))
      : null;

  return (
    <g
      data-shape-id={shape.id}
      transform={`translate(${String(shape.x)} ${String(shape.y)}) rotate(${String((shape.rotation * 180) / Math.PI)})`}
      opacity={shape.opacity}
    >
      {shape.type === 'geo' ? (
        props.geo === 'ellipse' ? (
          <ellipse
            cx={width / 2}
            cy={height / 2}
            rx={width / 2}
            ry={height / 2}
            stroke={color}
            strokeWidth={2}
            fill={fill}
            fillOpacity={0.18}
          />
        ) : props.geo === 'triangle' ? (
          <polygon
            points={[
              [width / 2, 0],
              [width, height],
              [0, height],
            ]
              .map((pair) => pair.join(','))
              .join(' ')}
            stroke={color}
            strokeWidth={2}
            fill={fill}
            fillOpacity={0.18}
          />
        ) : (
          <rect width={width} height={height} rx={2} stroke={color} strokeWidth={2} fill={fill} fillOpacity={0.18} />
        )
      ) : null}
      {stroke}
      {lines.length === 0 ? null : (
        <text
          x={shape.type === 'geo' ? width / 2 : 0}
          y={shape.type === 'geo' ? height / 2 : 0}
          fill={color}
          fontSize={fontSize}
          textAnchor={shape.type === 'geo' ? 'middle' : 'start'}
          dominantBaseline={shape.type === 'geo' ? 'middle' : 'hanging'}
          className="select-none"
        >
          {lines.map((line, index) => (
            <tspan key={index} x={shape.type === 'geo' ? width / 2 : 0} dy={index === 0 ? 0 : '1.25em'}>
              {line}
            </tspan>
          ))}
        </text>
      )}
      {selected && shape.type !== 'draw' ? (
        <rect width={width} height={height} stroke="#2264b9" strokeDasharray="6 4" fill="none" pointerEvents="none" />
      ) : null}
    </g>
  );
}

interface Gesture {
  readonly pointer: number;
  readonly tool: 'select' | 'pen';
  readonly start: DOMPoint;
  readonly original: BoardShape;
}

export function BoardSurface({
  label,
  shapes,
  tool,
  selected,
  newText,
  busy,
  onChoose,
  onShapes,
}: {
  readonly label: string;
  readonly shapes: readonly BoardShape[];
  readonly tool: DrawTool;
  readonly selected: string | null;
  readonly newText: string;
  readonly busy: boolean;
  readonly onChoose: (id: string | null) => void;
  readonly onShapes: (shapes: readonly BoardShape[]) => void;
}): ReactElement {
  const gesture = useRef<Gesture | null>(null);
  const draft = useRef<BoardShape | null>(null);
  const viewBox = useMemo(() => fitBoard(shapes), [shapes]);
  const [ghost, setGhost] = useState<BoardShape | null>(null);

  function remember(shape: BoardShape | null): void {
    draft.current = shape;
    setGhost(shape);
  }

  function pointerDown(event: PointerEvent<SVGSVGElement>): void {
    if (busy || event.button !== 0 || gesture.current !== null) return;
    const start = point(event);
    if (start === null) return;
    if (tool === 'select') {
      const element = event.target instanceof Element ? event.target.closest('[data-shape-id]') : null;
      const id = element?.getAttribute('data-shape-id') ?? null;
      onChoose(id);
      const found = shapes.find((shape) => shape.id === id);
      if (found === undefined || found.isLocked) return;
      gesture.current = { pointer: event.pointerId, tool, start, original: found };
    } else if (tool === 'pen') {
      const shape = newShape(shapes, tool, start, '');
      gesture.current = { pointer: event.pointerId, tool, start, original: shape };
      remember(shape);
    } else {
      const shape = newShape(shapes, tool, start, newText);
      onShapes([...shapes, shape]);
      onChoose(shape.id);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function pointerMove(event: PointerEvent<SVGSVGElement>): void {
    const active = gesture.current;
    if (active?.pointer !== event.pointerId) return;
    const end = point(event);
    if (end === null) return;
    const x = end.x - active.start.x;
    const y = end.y - active.start.y;
    const before = active.original;
    if (active.tool === 'select') {
      remember({ ...before, x: Math.round(before.x + x), y: Math.round(before.y + y) });
      return;
    }
    const current = draft.current ?? before;
    const points = current.props.segments?.[0]?.points ?? [];
    if (points.length >= maxMarksPerStroke) return;
    remember({
      ...current,
      props: {
        ...current.props,
        segments: [{ type: 'free', points: [...points, { x: Math.round(x), y: Math.round(y), z: 0.5 }] }],
      },
    });
  }

  function pointerEnd(event: PointerEvent<SVGSVGElement>, keep: boolean): void {
    const active = gesture.current;
    if (active?.pointer !== event.pointerId) return;
    const shape = draft.current;
    gesture.current = null;
    remember(null);
    if (keep && shape !== null) {
      onShapes(active.tool === 'pen' ? [...shapes, shape] : shapes.map((old) => (old.id === shape.id ? shape : old)));
      onChoose(shape.id);
    }
  }

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={viewBox}
      className="block h-auto max-h-[65dvh] min-h-60 w-full touch-none rounded-lg border border-border bg-surface"
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={(event) => {
        pointerEnd(event, true);
      }}
      onPointerCancel={(event) => {
        pointerEnd(event, false);
      }}
      onLostPointerCapture={(event) => {
        pointerEnd(event, false);
      }}
    >
      {shapes.map((shape) => (
        <ShapePicture key={shape.id} shape={ghost?.id === shape.id ? ghost : shape} selected={selected === shape.id} />
      ))}
      {ghost !== null && !shapes.some(({ id }) => id === ghost.id) ? (
        <ShapePicture shape={ghost} selected={false} />
      ) : null}
    </svg>
  );
}
