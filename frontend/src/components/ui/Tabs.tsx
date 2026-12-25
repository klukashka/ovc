import { type FocusEvent, type ReactElement, type ReactNode, useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router';

const tabClass = 'inline-flex min-h-11 items-center border-b-2 px-1 text-small';
const currentTabClass = `${tabClass} border-accent font-medium text-text`;
const otherTabClass = `${tabClass} border-transparent text-text-muted hover:text-text`;
const scrollingTabClass = 'whitespace-nowrap max-tablet:focus-visible:-outline-offset-2';

export type PhoneTabs = 'wrap' | 'spread' | 'scroll';

const phoneListClass: Readonly<Record<PhoneTabs, string>> = {
  wrap: 'flex flex-wrap gap-6',
  spread: 'flex flex-wrap justify-between gap-x-2 tablet:justify-start tablet:gap-6',
  scroll: 'flex gap-4 [scrollbar-width:none] max-tablet:overflow-x-auto tablet:flex-wrap tablet:gap-6',
};

export interface RouteTab<K extends string> {
  readonly key: K;
  readonly to: string;
  readonly label: ReactNode;
}

function revealTab(list: HTMLElement, tab: HTMLElement): void {
  const visible = list.getBoundingClientRect();
  const box = tab.getBoundingClientRect();
  if (box.right > visible.right) list.scrollLeft += Math.ceil(box.right - visible.right);
  if (box.left < visible.left) list.scrollLeft -= Math.ceil(visible.left - box.left);
}

function useCurrentTabInView(
  list: { readonly current: HTMLUListElement | null },
  current: string | null,
  scrolls: boolean,
): void {
  useLayoutEffect(() => {
    const element = scrolls ? list.current : null;
    const tab = element?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!element || !tab) {
      return undefined;
    }
    revealTab(element, element.querySelector<HTMLElement>('a:focus') ?? tab);
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            revealTab(element, element.querySelector<HTMLElement>('a:focus') ?? tab);
          });
    observer?.observe(tab);
    observer?.observe(element);
    for (const item of element.children) observer?.observe(item);
    return (): void => {
      observer?.disconnect();
    };
  }, [list, current, scrolls]);
}

export function RouteTabs<K extends string>({
  label,
  tabs,
  current,
  onPhones = 'wrap',
  busy = false,
}: {
  readonly label: string;
  readonly tabs: readonly RouteTab<K>[];
  readonly current: K | null;
  readonly onPhones?: PhoneTabs;
  readonly busy?: boolean;
}): ReactElement {
  const list = useRef<HTMLUListElement>(null);
  useCurrentTabInView(list, current, onPhones === 'scroll');
  const linkClass = (key: K): string => {
    const shown = key === current ? currentTabClass : otherTabClass;
    return onPhones === 'scroll' ? `${shown} ${scrollingTabClass}` : shown;
  };
  return (
    <nav aria-label={label} aria-busy={busy} className="border-b border-border">
      <ul ref={list} className={phoneListClass[onPhones]}>
        {tabs.map((tab) => (
          <li key={tab.key}>
            <Link
              onFocus={(event) => {
                if (onPhones === 'scroll' && list.current !== null) revealTab(list.current, event.currentTarget);
              }}
              to={tab.to}
              aria-current={tab.key === current ? 'page' : undefined}
              className={linkClass(tab.key)}
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const segmentClass =
  'inline-flex min-h-11 max-w-full min-w-0 items-center justify-center gap-2 rounded-sm border border-transparent px-3 text-small text-text-muted hover:text-text aria-pressed:border-border-strong aria-pressed:bg-field aria-pressed:font-medium aria-pressed:text-text desktop:pointer-fine:min-h-10';

const fillingSegmentClass = `${segmentClass} grow tablet:grow-0`;

export interface Segment<V extends string> {
  readonly value: V;
  readonly label: ReactNode;
}

export type SegmentedLabel = { readonly label: string } | { readonly labelledBy: string };

export function SegmentedControl<V extends string>({
  name,
  segments,
  chosen,
  fill = false,
  onChoose,
  onSegmentFocus,
}: {
  readonly name: SegmentedLabel;
  readonly segments: readonly Segment<V>[];
  readonly chosen: V;
  readonly fill?: boolean;
  readonly onChoose: (value: V) => void;
  readonly onSegmentFocus?: (event: FocusEvent<HTMLButtonElement>) => void;
}): ReactElement {
  return (
    <div
      role="group"
      {...('label' in name ? { 'aria-label': name.label } : { 'aria-labelledby': name.labelledBy })}
      className="inline-flex flex-wrap gap-1 rounded-md bg-hover p-1"
    >
      {segments.map((segment) => (
        <button
          key={segment.value}
          type="button"
          aria-pressed={segment.value === chosen}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            onChoose(segment.value);
          }}
          onFocus={onSegmentFocus}
          className={fill ? fillingSegmentClass : segmentClass}
        >
          {segment.label}
        </button>
      ))}
    </div>
  );
}
