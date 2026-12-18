import {
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import { lastInputWasKeyboard } from './inputModality.ts';
import { type PanelWidth, type WidthBounds, boundedWidth, steppedWidth } from './panelWidths.ts';

interface Drag {
  readonly pointer: number;
  readonly x: number;
  readonly start: PanelWidth;
  readonly savedStyle: string;
  width: PanelWidth;
  moved: boolean;
}

export function PanelSeparator({
  label,
  panelId,
  value,
  saved,
  bounds,
  limit,
  root,
  variable,
  onChange,
  sidebar = false,
}: {
  readonly label: string;
  readonly panelId: string;
  readonly value: PanelWidth;
  readonly saved: PanelWidth;
  readonly bounds: WidthBounds;
  readonly limit?: number;
  readonly root: RefObject<HTMLDivElement | null>;
  readonly variable: '--sidebar-width' | '--chat-list-width';
  readonly onChange: (width: PanelWidth) => void;
  readonly sidebar?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const separator = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const badge = useRef<HTMLSpanElement>(null);
  const drag = useRef<Drag | null>(null);
  const frame = useRef(0);
  const releaseFrame = useRef(0);
  const suppressClick = useRef(false);
  const [position, setPosition] = useState<{ readonly left: number; readonly top: number } | null>(null);
  const [hint, setHint] = useState<{ readonly left: number; readonly top: number } | null>(null);
  const range: WidthBounds = limit === undefined ? bounds : { ...bounds, max: limit };

  function frameElement(): HTMLElement | null {
    return root.current?.closest<HTMLElement>('[data-panel-frame]') ?? root.current;
  }

  function paint(width: PanelWidth): void {
    root.current?.style.setProperty(variable, `${String(width)}px`);
    separator.current?.setAttribute('aria-valuenow', String(width));
    separator.current?.setAttribute('aria-valuetext', t('frame.panelWidthValue', { count: width }));
    if (badge.current !== null) badge.current.textContent = t('frame.panelWidthBadge', { count: width });
  }

  function settle(): void {
    frameElement()?.classList.remove('select-none');
    separator.current?.removeAttribute('data-dragging');
    cancelAnimationFrame(releaseFrame.current);
    releaseFrame.current = requestAnimationFrame((): void => {
      releaseFrame.current = requestAnimationFrame((): void => {
        root.current?.removeAttribute('data-panel-resizing');
      });
    });
  }

  function commit(width: PanelWidth): void {
    if (width === value) {
      settle();
      return;
    }
    root.current?.setAttribute('data-panel-resizing', '');
    paint(width);
    onChange(width);
    settle();
  }

  function reset(): void {
    const width = boundedWidth(bounds.default, bounds);
    if (width !== saved) {
      root.current?.setAttribute('data-panel-resizing', '');
      onChange(width);
    }
    settle();
  }

  function cancel(): void {
    const active = drag.current;
    if (active === null) return;
    drag.current = null;
    cancelAnimationFrame(frame.current);
    suppressClick.current = active.moved;
    paint(active.start);
    root.current?.style.setProperty(variable, active.savedStyle);
    settle();
    if (separator.current?.hasPointerCapture(active.pointer) === true)
      separator.current.releasePointerCapture(active.pointer);
  }

  function closeWhenFocusLeaves(event: ReactFocusEvent<HTMLButtonElement>): void {
    if (!(event.relatedTarget instanceof Node) || menu.current?.contains(event.relatedTarget) !== true)
      setPosition(null);
  }

  function closeOnEscape(event: ReactKeyboardEvent<HTMLButtonElement>): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    setPosition(null);
    separator.current?.focus({ preventScroll: true });
  }

  useEffect((): (() => void) => {
    const element = root.current;
    const selectionRoot = element?.closest<HTMLElement>('[data-panel-frame]') ?? element;
    return (): void => {
      cancelAnimationFrame(frame.current);
      cancelAnimationFrame(releaseFrame.current);
      if (drag.current !== null) element?.style.setProperty(variable, drag.current.savedStyle);
      element?.removeAttribute('data-panel-resizing');
      selectionRoot?.classList.remove('select-none');
    };
  }, [root, variable]);

  useEffect((): (() => void) | undefined => {
    if (hint === null) return undefined;
    const dismiss = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setHint(null);
    };
    document.addEventListener('keydown', dismiss);
    return (): void => {
      document.removeEventListener('keydown', dismiss);
    };
  }, [hint]);

  useEffect((): (() => void) | undefined => {
    if (position === null) return undefined;
    const close = (): void => {
      if (menu.current?.contains(document.activeElement) === true) separator.current?.focus({ preventScroll: true });
      setPosition(null);
    };
    const outside = (event: PointerEvent): void => {
      if (
        event.target instanceof Node &&
        !menu.current?.contains(event.target) &&
        !separator.current?.contains(event.target)
      )
        setPosition(null);
    };
    window.addEventListener('resize', close);
    document.addEventListener('pointerdown', outside);
    return (): void => {
      window.removeEventListener('resize', close);
      document.removeEventListener('pointerdown', outside);
    };
  }, [position]);

  return (
    <>
      <div
        ref={separator}
        role="separator"
        tabIndex={0}
        aria-label={label}
        aria-orientation="vertical"
        aria-controls={panelId}
        aria-valuemin={range.min}
        aria-valuemax={range.max}
        aria-valuenow={value}
        aria-valuetext={t('frame.panelWidthValue', { count: value })}
        data-frame-control={sidebar ? 'sidebarToggle' : undefined}
        data-panel-separator={sidebar ? 'sidebar' : 'list'}
        data-messages-part={sidebar ? undefined : 'list'}
        className={`panel-separator absolute inset-y-0 z-20 touch-none cursor-col-resize outline-none ${sidebar ? 'left-full' : '-right-7'}`}
        onPointerEnter={(event): void => {
          if (event.pointerType !== 'touch' && drag.current === null)
            setHint({
              left: Math.min(event.clientX + 16, window.innerWidth - 380),
              top: Math.min(event.clientY + 16, window.innerHeight - 60),
            });
        }}
        onPointerLeave={(): void => {
          setHint(null);
        }}
        onFocus={(event): void => {
          if (lastInputWasKeyboard()) event.currentTarget.setAttribute('data-keyboard-focus', '');
        }}
        onBlur={(event): void => {
          event.currentTarget.removeAttribute('data-keyboard-focus');
        }}
        onPointerDown={(event): void => {
          if (event.button !== 0 || !event.isPrimary) return;
          event.currentTarget.removeAttribute('data-keyboard-focus');
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = {
            pointer: event.pointerId,
            x: event.clientX,
            start: value,
            savedStyle: root.current?.style.getPropertyValue(variable) ?? '',
            width: value,
            moved: false,
          };
          suppressClick.current = false;
          setHint(null);
        }}
        onPointerMove={(event): void => {
          const active = drag.current;
          if (active?.pointer !== event.pointerId) return;
          if (!active.moved) {
            if (Math.abs(event.clientX - active.x) <= 3) return;
            cancelAnimationFrame(releaseFrame.current);
            active.moved = true;
          }
          active.width = boundedWidth(active.start + event.clientX - active.x, range);
          root.current?.setAttribute('data-panel-resizing', '');
          frameElement()?.classList.add('select-none');
          event.currentTarget.setAttribute('data-dragging', '');
          setPosition(null);
          cancelAnimationFrame(frame.current);
          frame.current = requestAnimationFrame((): void => {
            paint(active.width);
          });
        }}
        onPointerUp={(event): void => {
          const active = drag.current;
          if (active?.pointer !== event.pointerId) return;
          drag.current = null;
          cancelAnimationFrame(frame.current);
          suppressClick.current = active.moved;
          if (active.moved) {
            if (active.width === value) {
              paint(active.start);
              root.current?.style.setProperty(variable, active.savedStyle);
            }
            commit(active.width);
          }
          if (event.currentTarget.hasPointerCapture(event.pointerId))
            event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onKeyDown={(event): void => {
          if (event.key === 'Escape') {
            event.preventDefault();
            cancel();
            setPosition(null);
            setHint(null);
            return;
          }
          if (lastInputWasKeyboard()) event.currentTarget.setAttribute('data-keyboard-focus', '');
          if (event.key === 'Enter') {
            event.preventDefault();
            reset();
            return;
          }
          const next =
            event.key === 'ArrowLeft'
              ? steppedWidth(value, -16, range)
              : event.key === 'ArrowRight'
                ? steppedWidth(value, 16, range)
                : event.key === 'Home'
                  ? boundedWidth(range.min, range)
                  : event.key === 'End'
                    ? boundedWidth(range.max, range)
                    : null;
          if (next === null) return;
          event.preventDefault();
          commit(next);
        }}
        onClick={(event): void => {
          if (suppressClick.current) {
            suppressClick.current = false;
            return;
          }
          event.currentTarget.focus({ preventScroll: true });
          if (event.detail === 2) {
            setPosition(null);
            reset();
            return;
          }
          const box = event.currentTarget.getBoundingClientRect();
          setHint(null);
          setPosition(
            position === null
              ? {
                  left: Math.max(8, Math.min(box.right + 8, window.innerWidth - 232)),
                  top: Math.max(8, Math.min(event.clientY || box.top + 32, window.innerHeight - 156)),
                }
              : null,
          );
        }}
      >
        <span aria-hidden="true" data-panel-handle="" className="panel-handle absolute inset-y-0 w-1 bg-accent">
          <span className="absolute top-1/2 left-1/2 h-8 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent" />
        </span>
        <span
          ref={badge}
          aria-hidden="true"
          className="panel-width-badge absolute top-1/2 left-5 rounded-sm bg-text px-2 py-1 text-small whitespace-nowrap text-bg"
        />
      </div>
      {position === null ? null : (
        <div
          ref={menu}
          role="group"
          aria-label={label}
          data-frame-control={sidebar ? 'sidebarToggle' : undefined}
          data-messages-part={sidebar ? undefined : 'list'}
          style={position}
          className="fixed z-30 w-56 rounded-lg border border-border bg-surface p-1 shadow-raised"
        >
          {(
            [
              { text: 'frame.panelNarrower', width: steppedWidth(value, -16, range), disabled: value <= range.min },
              { text: 'frame.panelWider', width: steppedWidth(value, 16, range), disabled: value >= range.max },
            ] as const
          ).map((choice): ReactElement => (
            <button
              key={choice.text}
              type="button"
              tabIndex={0}
              aria-disabled={choice.disabled}
              className="flex min-h-11 w-full items-center rounded-sm px-2.5 text-small hover:bg-hover desktop:pointer-fine:min-h-8"
              onBlur={closeWhenFocusLeaves}
              onKeyDown={closeOnEscape}
              onClick={(): void => {
                if (!choice.disabled) commit(choice.width);
              }}
            >
              {t(choice.text)}
            </button>
          ))}
          <button
            type="button"
            tabIndex={0}
            className="flex min-h-11 w-full items-center rounded-sm px-2.5 text-small hover:bg-hover desktop:pointer-fine:min-h-8"
            onBlur={closeWhenFocusLeaves}
            onKeyDown={closeOnEscape}
            onClick={(): void => {
              reset();
              setPosition(null);
              separator.current?.focus({ preventScroll: true });
            }}
          >
            {t('frame.panelDefaultWidth')}
          </button>
        </div>
      )}
      {hint === null ? null : (
        <span
          aria-hidden="true"
          style={hint}
          className="pointer-events-none fixed z-30 max-w-96 rounded-sm bg-text px-2 py-1 text-small text-bg"
        >
          {t('frame.panelHint')}
        </span>
      )}
    </>
  );
}
