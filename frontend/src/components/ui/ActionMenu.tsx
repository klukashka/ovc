import { Fragment, type ReactElement, type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';

import { primaryButtonClass } from './Form.tsx';
import { WarningIcon } from './icons.tsx';

export type MenuTrigger = 'icon' | 'primary';

export const menuButtonClass =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border-strong px-3 text-button text-text hover:bg-hover active:bg-border aria-disabled:opacity-60';

const menuItemClass =
  'flex min-h-11 w-full items-center gap-2 rounded-sm px-2.5 text-left text-small hover:bg-hover aria-disabled:opacity-60 desktop:pointer-fine:min-h-8';

const dangerMenuItemClass = `${menuItemClass} text-danger`;

const hintedMenuItemClass =
  'flex min-h-11 w-full flex-col items-start justify-center gap-0.5 rounded-sm px-2.5 py-1.5 text-left text-small hover:bg-hover aria-disabled:opacity-60';

const triggerClass: Readonly<Record<MenuTrigger, string>> = {
  icon: menuButtonClass,
  primary: `${primaryButtonClass} gap-2`,
};

type MenuAlign = 'start' | 'end' | 'fit';

const menuPosition: Readonly<Record<'start' | 'end', string>> = { start: 'left-0', end: 'right-0' };

const menuWidth = { hinted: 288, plain: 224 } as const;

const viewportGutter = 16;

export interface MenuItem {
  readonly label: string;
  readonly onChoose: () => void;
  readonly danger?: boolean;
  readonly hint?: string;
  readonly group?: string;
  readonly unavailable?: boolean;
}

function itemClassOf(item: MenuItem): string {
  if (item.hint !== undefined) {
    return item.danger === true ? `${hintedMenuItemClass} text-danger` : hintedMenuItemClass;
  }
  return item.danger === true ? dangerMenuItemClass : menuItemClass;
}

export function ActionMenu({
  label,
  busy = false,
  unavailable,
  items,
  buttonRef,
  buttonId,
  align = 'end',
  trigger = 'icon',
  children,
}: {
  readonly label: string;
  readonly busy?: boolean;
  readonly unavailable: boolean;
  readonly items: readonly MenuItem[];
  readonly buttonRef?: RefObject<HTMLButtonElement | null>;
  readonly buttonId?: string;
  readonly align?: MenuAlign;
  readonly trigger?: MenuTrigger;
  readonly children: ReactNode;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const [fitsEnd, setFitsEnd] = useState(true);
  const menuId = useId();
  const container = useRef<HTMLDivElement>(null);
  const ownButton = useRef<HTMLButtonElement>(null);
  const button = buttonRef ?? ownButton;
  const routineItems = items.filter((item) => item.danger !== true);
  const dangerItems = items.filter((item) => item.danger === true);

  const hinted = items.some((item) => item.hint !== undefined);

  function itemButton(item: MenuItem): ReactElement {
    const itemId = `${menuId}-${String(items.indexOf(item))}`;
    return (
      <button
        key={item.label}
        type="button"
        tabIndex={0}
        aria-labelledby={item.hint === undefined ? undefined : `${itemId}-label`}
        aria-describedby={item.hint === undefined ? undefined : `${itemId}-hint`}
        aria-disabled={unavailable || item.unavailable === true}
        onClick={() => {
          if (unavailable || item.unavailable === true) {
            return;
          }
          setOpen(false);
          button.current?.focus();
          item.onChoose();
        }}
        className={itemClassOf(item)}
      >
        {item.hint === undefined ? (
          <>
            {item.danger === true ? <WarningIcon /> : null}
            {item.label}
          </>
        ) : (
          <>
            <span id={`${itemId}-label`} className="flex items-center gap-2 text-strong">
              {item.danger === true ? <WarningIcon /> : null}
              {item.label}
            </span>
            <span id={`${itemId}-hint`} className="text-text-muted">
              {item.hint}
            </span>
          </>
        )}
      </button>
    );
  }

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const element = container.current;
    function closeOnOutsidePointer(event: PointerEvent): void {
      if (event.target instanceof Node && element?.contains(event.target) !== true) {
        setOpen(false);
      }
    }
    function closeOnEscape(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }
    }
    function closeOnFocusLeaving(event: FocusEvent): void {
      const target = event.relatedTarget;
      if (target instanceof Node && element?.contains(target) !== true) {
        setOpen(false);
      }
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    element?.addEventListener('keydown', closeOnEscape);
    element?.addEventListener('focusout', closeOnFocusLeaving);
    return (): void => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      element?.removeEventListener('keydown', closeOnEscape);
      element?.removeEventListener('focusout', closeOnFocusLeaving);
    };
  }, [open, button]);

  return (
    <div ref={container} className="relative">
      <button
        id={buttonId}
        ref={button}
        type="button"
        tabIndex={0}
        aria-expanded={open}
        aria-controls={menuId}
        data-hint={trigger === 'primary' ? undefined : label}
        aria-label={trigger === 'primary' ? undefined : label}
        aria-disabled={unavailable}
        aria-busy={busy}
        onClick={(event) => {
          if (!unavailable) {
            const width = hinted ? menuWidth.hinted : menuWidth.plain;
            const box = event.currentTarget.getBoundingClientRect();
            const fitsStart = box.left + width <= window.innerWidth - viewportGutter;
            setFitsEnd(box.right >= width + viewportGutter || !fitsStart);
            setOpen((value) => !value);
          }
        }}
        className={triggerClass[trigger]}
      >
        {trigger === 'primary' ? (
          <>
            {label}
            {children}
          </>
        ) : (
          children
        )}
      </button>
      {open ? (
        <div
          id={menuId}
          className={`absolute top-full ${menuPosition[align === 'fit' ? (fitsEnd ? 'end' : 'start') : align]} z-20 mt-1 ${hinted ? 'w-72' : 'w-56'} rounded-lg border border-border bg-surface p-1 shadow-raised dark:border-border-strong dark:shadow-none`}
        >
          {routineItems.map((item, index) => (
            <Fragment key={item.label}>
              {item.group !== undefined && item.group !== routineItems[index - 1]?.group ? (
                <>
                  {index === 0 ? null : <hr className="my-1 border-border" />}
                  <p className="px-2.5 py-2 text-small text-text-muted">{item.group}</p>
                </>
              ) : null}
              {itemButton(item)}
            </Fragment>
          ))}
          {dangerItems.length === 0 || routineItems.length === 0 ? null : <hr className="my-1 border-border" />}
          {dangerItems.map(itemButton)}
        </div>
      ) : null}
    </div>
  );
}
