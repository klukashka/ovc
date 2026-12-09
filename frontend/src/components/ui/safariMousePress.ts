import { act, fireEvent } from '@testing-library/react';

export function pressWithSafariMouse(control: HTMLElement): void {
  act(() => {
    fireEvent.pointerDown(control);
    control.closest<HTMLElement>('[tabindex]')?.focus();
  });
  if (!control.isConnected) {
    return;
  }
  act(() => {
    control.click();
  });
}
