import { type ReactElement, useLayoutEffect, useRef } from 'react';

import type { ChannelFilter } from './filters.ts';
import type { ChatTexts } from './translations.ts';

export function ChannelFilters({
  filter,
  student,
  texts,
  onChange,
}: {
  readonly filter: ChannelFilter;
  readonly student: boolean;
  readonly texts: ChatTexts;
  readonly onChange: (filter: ChannelFilter) => void;
}): ReactElement {
  const labels: Readonly<Record<ChannelFilter, string>> = {
    all: texts.filterAll,
    direct: student ? texts.filterTutors : texts.filterStudents,
    group: texts.filterGroups,
  };
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = row.current;
    const pressed = container?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!container || !pressed) return;
    function reveal(scroller: HTMLElement, target: HTMLElement): void {
      const visible = scroller.getBoundingClientRect();
      const box = target.getBoundingClientRect();
      if (box.right > visible.right) scroller.scrollLeft += Math.ceil(box.right - visible.right);
      if (box.left < visible.left) scroller.scrollLeft -= Math.ceil(visible.left - box.left);
    }
    reveal(container, pressed);
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            reveal(container, pressed);
          });
    observer?.observe(pressed);
    observer?.observe(container);
    return (): void => {
      observer?.disconnect();
    };
  }, [filter]);
  return (
    <div
      ref={row}
      role="group"
      aria-label={texts.filters}
      className="flex min-w-0 max-w-full flex-nowrap gap-1 overflow-x-auto [scrollbar-width:none] after:block after:w-px after:shrink-0 after:content-['']"
    >
      {(['all', 'direct', 'group'] as const).map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={value === filter}
          className="min-h-11 min-w-11 shrink-0 rounded-md px-2 text-small hover:bg-hover aria-pressed:bg-hover aria-pressed:font-semibold"
          onClick={(event) => {
            event.currentTarget.focus();
            onChange(value);
          }}
        >
          {labels[value]}
        </button>
      ))}
    </div>
  );
}
