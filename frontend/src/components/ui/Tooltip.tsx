import { type ReactElement, type ReactNode, useEffect, useRef, useState } from 'react';

export function Tooltip({ text, children }: { readonly text: string; readonly children: ReactNode }): ReactElement {
  const [shown, setShown] = useState(false);
  const wrapper = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const element = wrapper.current;
    if (element === null) {
      return undefined;
    }
    let pressedByPointer = false;
    function showOnMouse(event: PointerEvent): void {
      if (event.pointerType === 'mouse') {
        setShown(true);
      }
    }
    function hide(): void {
      setShown(false);
    }
    function rememberPointerPress(): void {
      pressedByPointer = true;
    }
    function showOnKeyboardFocus(): void {
      if (!pressedByPointer) {
        setShown(true);
      }
    }
    function hideOnFocusLeaving(): void {
      pressedByPointer = false;
      setShown(false);
    }
    element.addEventListener('pointerenter', showOnMouse);
    element.addEventListener('pointerleave', hide);
    element.addEventListener('pointerdown', rememberPointerPress);
    element.addEventListener('focusin', showOnKeyboardFocus);
    element.addEventListener('focusout', hideOnFocusLeaving);
    return (): void => {
      element.removeEventListener('pointerenter', showOnMouse);
      element.removeEventListener('pointerleave', hide);
      element.removeEventListener('pointerdown', rememberPointerPress);
      element.removeEventListener('focusin', showOnKeyboardFocus);
      element.removeEventListener('focusout', hideOnFocusLeaving);
    };
  }, []);

  useEffect(() => {
    if (!shown) {
      return undefined;
    }
    function hideOnEscape(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setShown(false);
      }
    }
    document.addEventListener('keydown', hideOnEscape, true);
    return (): void => {
      document.removeEventListener('keydown', hideOnEscape, true);
    };
  }, [shown]);

  return (
    <span ref={wrapper} className="relative inline-flex shrink-0">
      {children}
      {shown ? (
        <span
          data-tooltip=""
          aria-hidden="true"
          className="absolute start-0 top-full z-30 mt-1 w-max before:absolute before:inset-x-0 before:-top-1 before:h-1 max-w-[min(20rem,calc(100vw-2rem))] rounded-sm bg-text px-2 py-1 text-small [overflow-wrap:anywhere] text-bg"
        >
          {text}
        </span>
      ) : null}
    </span>
  );
}
