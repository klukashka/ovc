import { type ReactElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { quietButtonClass } from '../../components/ui/Form.tsx';
import { MoreIcon } from '../../components/ui/icons.tsx';
import type { ChatTexts } from './translations.ts';

export interface ChatDestination {
  readonly to: string;
  readonly label: string;
}

export function ChatActions({
  texts,
  destination,
  members,
}: {
  readonly texts: ChatTexts;
  readonly destination: ChatDestination | null;
  readonly members: { readonly listId: string; readonly open: boolean; readonly toggle: () => void } | null;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    function outside(event: PointerEvent): void {
      if (
        event.target instanceof Node &&
        !menu.current?.contains(event.target) &&
        !button.current?.contains(event.target)
      )
        setOpen(false);
    }
    function escape(event: KeyboardEvent): void {
      if (event.key !== 'Escape' || container.current?.contains(document.activeElement) !== true) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    }
    function focusLeaving(event: FocusEvent): void {
      const target = event.relatedTarget;
      if (target instanceof Node && container.current?.contains(target) !== true) setOpen(false);
    }
    const element = container.current;
    document.addEventListener('keydown', escape);
    document.addEventListener('pointerdown', outside);
    element?.addEventListener('focusout', focusLeaving);
    return (): void => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      element?.removeEventListener('focusout', focusLeaving);
    };
  }, [open]);
  return (
    <div ref={container} className="relative shrink-0">
      <button
        ref={button}
        type="button"
        tabIndex={0}
        data-hint=""
        aria-label={texts.chatActions}
        aria-expanded={open}
        aria-controls={id}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-icon hover:bg-hover hover:text-text"
        onClick={() => {
          setOpen(!open);
        }}
      >
        <MoreIcon size={18} />
      </button>
      {open ? (
        <div
          ref={menu}
          id={id}
          className="absolute top-full right-0 z-20 flex w-max max-w-[calc(100vw-2rem)] flex-col gap-1 rounded-md border border-border bg-surface p-2 shadow-raised"
        >
          {destination === null ? null : (
            <Link to={destination.to} tabIndex={0} className={quietButtonClass}>
              {destination.label}
            </Link>
          )}
          {members === null ? null : (
            <button
              type="button"
              tabIndex={0}
              aria-expanded={members.open}
              aria-controls={members.listId}
              className={quietButtonClass}
              onClick={() => {
                setOpen(false);
                button.current?.focus();
                members.toggle();
              }}
            >
              {texts.members}
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
