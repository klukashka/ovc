import { type RefObject, useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

import type { IssueItem } from './api.ts';

export function useIssueReturnFocus(list: RefObject<HTMLElement | null>, items: readonly IssueItem[]): void {
  const location = useLocation();
  const { key } = location;
  const state: unknown = location.state;
  const returned = useRef('');
  const id = typeof state === 'object' && state !== null && 'focusAssignment' in state ? state.focusAssignment : null;
  const available = typeof id === 'string' && items.some((item) => item.id === id);
  useEffect(() => {
    if (typeof id !== 'string' || !available || returned.current === key) return;
    const link = list.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"] [data-row-link]`);
    if (link === undefined || link === null) return;
    const focus = window.requestAnimationFrame(() => {
      if (link.isConnected) {
        returned.current = key;
        link.focus();
      }
    });
    return (): void => {
      window.cancelAnimationFrame(focus);
    };
  }, [available, id, key, list]);
}
