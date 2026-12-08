import { type KeyboardEvent, type PointerEvent, type ReactElement, type ReactNode, useRef, useState } from 'react';

export function Tooltip({ text, children }: { readonly text: string; readonly children: ReactNode }): ReactElement {
  const [shown, setShown] = useState(false);
  const pressedByPointer = useRef(false);

  function showOnMouse(event: PointerEvent<HTMLSpanElement>): void {
    if (event.pointerType === 'mouse') {
      setShown(true);
    }
  }

  function showOnKeyboardFocus(): void {
    if (!pressedByPointer.current) {
      setShown(true);
    }
  }

  function hideOnEscape(event: KeyboardEvent<HTMLSpanElement>): void {
    if (event.key === 'Escape' && shown) {
      event.preventDefault();
      event.stopPropagation();
      setShown(false);
    }
  }

  return (
    <span
      className="relative inline-flex shrink-0"
      onPointerEnter={showOnMouse}
      onPointerLeave={() => {
        setShown(false);
      }}
      onPointerDown={() => {
        pressedByPointer.current = true;
      }}
      onFocus={showOnKeyboardFocus}
      onBlur={() => {
        pressedByPointer.current = false;
        setShown(false);
      }}
      onKeyDown={hideOnEscape}
    >
      {children}
      {shown ? (
        <span
          data-tooltip=""
          aria-hidden="true"
          className="absolute start-0 top-full z-30 mt-1 w-max max-w-[min(20rem,calc(100vw-2rem))] rounded-sm bg-text px-2 py-1 text-small [overflow-wrap:anywhere] text-bg"
        >
          {text}
        </span>
      ) : null}
    </span>
  );
}
