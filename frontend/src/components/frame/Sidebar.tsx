import type { TFunction } from 'i18next';
import {
  type FocusEvent as ReactFocusEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useScheduler } from '../../app/clock.ts';
import { signInAddress } from '../../routes/access.ts';
import { signInPageReadyOrLimit } from '../../routes/signInPageModule.ts';
import { Link, useLocation, useNavigate } from 'react-router';

import { type Section, type SectionCounts, isCurrent, roleSections, trailingSections } from '../../app/sections.ts';
import { type Me, useSignOut } from '../../lib/api/session.ts';
import { reachable } from '../../routes/access.ts';
import { provisionallyLinked, useProvisionalLink } from '../../routes/provisionalLink.ts';
import { hintDelay } from '../ui/Tooltip.tsx';
import { ActionButton } from '../ui/Form.tsx';
import { EmblemSlot } from './EmblemSlot.tsx';
import { lastInputWasKeyboard } from './inputModality.ts';

interface SidebarProps {
  readonly me: Me;
  readonly counts: SectionCounts;
  readonly unread: number | null;
  readonly toggle: ((tipProps: RailTipProps) => ReactNode) | null;
  readonly rail?: boolean;
  readonly fixed?: boolean;
  readonly onNavigate: () => void;
}

interface RailTip {
  readonly label: string;
  readonly top: number;
  readonly scrollTop: number;
}

interface RailTips {
  readonly show: (label: string, control: HTMLElement) => void;
  readonly point: (label: string, control: HTMLElement, moved: boolean) => void;
  readonly hide: (event: ReactPointerEvent<HTMLElement> | ReactFocusEvent<HTMLElement>) => void;
  readonly clear: () => void;
  readonly scrolled: (scroller: HTMLElement) => void;
}

export interface RailTipProps {
  readonly onPointerEnter?: (event: ReactPointerEvent<HTMLElement>) => void;
  readonly onPointerMove?: (event: ReactPointerEvent<HTMLElement>) => void;
  readonly onPointerLeave?: (event: ReactPointerEvent<HTMLElement>) => void;
  readonly onFocus?: (event: ReactFocusEvent<HTMLElement>) => void;
  readonly onBlur?: (event: ReactFocusEvent<HTMLElement>) => void;
}

const tipId = 'frame-rail-tip';

function expanded(control: HTMLElement): boolean {
  return control.getAttribute('aria-expanded') === 'true';
}

function railTipHandlers(tips: RailTips | null, label: string): RailTipProps {
  if (tips === null) {
    return {};
  }
  return {
    onPointerEnter: (event: ReactPointerEvent<HTMLElement>): void => {
      if (event.pointerType !== 'touch' && !expanded(event.currentTarget)) {
        tips.point(label, event.currentTarget, false);
      }
    },
    onPointerMove: (event: ReactPointerEvent<HTMLElement>): void => {
      if (event.pointerType !== 'touch' && !expanded(event.currentTarget)) {
        tips.point(label, event.currentTarget, true);
      }
    },
    onPointerLeave: tips.hide,
    onFocus: (event: ReactFocusEvent<HTMLElement>): void => {
      if (lastInputWasKeyboard() && !expanded(event.currentTarget)) {
        tips.show(label, event.currentTarget);
      }
    },
    onBlur: tips.hide,
  };
}

function railEdge(control: HTMLElement): number {
  const rail = control.closest('[data-frame-rail]');
  if (rail === null) throw new Error('rail_control_outside_rail');
  return rail.getBoundingClientRect().right;
}

function railItemClass(rail: boolean, current: boolean): string {
  const state = current
    ? 'bg-accent-soft font-medium text-text shadow-[inset_3px_0_0_0_var(--color-accent)]'
    : 'text-text-muted hover:bg-hover hover:text-text';
  const shape = rail ? 'relative size-11 justify-center' : 'min-h-11 gap-2.5 ps-3.5 pe-2.5';
  return `flex items-center rounded-sm text-small transition-colors duration-(--duration-press) ease-quiet ${shape} ${state}`;
}

function railBadgeClass(rail: boolean): string {
  return rail
    ? 'absolute top-0.5 right-0.5 min-w-4 rounded-full bg-sidebar px-1 text-center tabular text-label font-medium text-text'
    : 'tabular text-label font-medium text-text-muted';
}

export function homeworkCountName(t: TFunction, section: Section, count: number): string {
  const toCheck = section.to !== '/homework';
  return count > 99
    ? t(toCheck ? 'frame.homeworkToCheckOverCap' : 'frame.homeworkToDoOverCap')
    : t(toCheck ? 'frame.homeworkToCheck' : 'frame.homeworkToDo', { count });
}

export function studentCountName(t: TFunction, count: number): string {
  return count > 99 ? t('frame.studentsOverCap') : t('frame.studentsWithCount', { count });
}

function SidebarItem({
  section,
  count,
  current,
  onNavigate,
  tips,
}: {
  readonly section: Section;
  readonly count: number;
  readonly current: boolean;
  readonly onNavigate: () => void;
  readonly tips: RailTips | null;
}): ReactElement {
  const { t } = useTranslation();
  const { Icon } = section;
  const rail = tips !== null;
  const label = t(`section.${section.key}`);
  return (
    <li>
      <Link
        to={section.to}
        onClick={onNavigate}
        {...railTipHandlers(tips, label)}
        aria-current={current ? 'page' : undefined}
        aria-label={
          count <= 0
            ? undefined
            : section.key === 'messages'
              ? count > 99
                ? t('frame.messagesOverCap')
                : t('frame.messagesWithCount', { count })
              : section.key === 'homework'
                ? homeworkCountName(t, section, count)
                : section.key === 'students'
                  ? studentCountName(t, count)
                  : undefined
        }
        data-sidebar-item=""
        data-frame-control={`section:${section.key}`}
        className={railItemClass(rail, current)}
      >
        <span className="text-icon">
          <Icon />
        </span>
        <span className={rail ? 'sr-only' : 'flex-1'}>{label}</span>
        {count > 0 ? <span className={railBadgeClass(rail)}>{count > 99 ? '99+' : count}</span> : null}
      </Link>
    </li>
  );
}

function AccountMenu({
  me,
  tips,
  fixed,
}: {
  readonly me: Me;
  readonly tips: RailTips | null;
  readonly fixed: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const scheduler = useScheduler();
  const signing = useSignOut(
    () => {
      void navigate(signInAddress, { replace: true });
    },
    undefined,
    () => signInPageReadyOrLimit(scheduler),
  );
  const menuId = useId();
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const initial = Array.from(me.name.trim()).at(0) ?? '';
  const rail = tips !== null;
  const [menuTop, setMenuTop] = useState(0);
  const [menuLeft, setMenuLeft] = useState(0);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    function closeOnOutsidePointer(event: PointerEvent): void {
      if (event.target instanceof Node && container.current?.contains(event.target) !== true) {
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
    let pointerInside = false;
    function notePointerInside(): void {
      pointerInside = true;
    }
    function notePointerReleased(): void {
      pointerInside = false;
    }
    function closeOnFocusLeaving(event: FocusEvent): void {
      const target = event.relatedTarget;
      const leftForElsewhere = target instanceof Node && container.current?.contains(target) !== true;
      const leftForNothing = !(target instanceof Node) && !pointerInside;
      if (leftForElsewhere || leftForNothing) {
        setOpen(false);
      }
    }
    function closeOnDialogCancel(): void {
      setOpen(false);
      button.current?.focus();
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    container.current?.addEventListener('keydown', closeOnEscape);
    container.current?.addEventListener('focusout', closeOnFocusLeaving);
    container.current?.addEventListener('pointerdown', notePointerInside);
    document.addEventListener('pointerup', notePointerReleased);
    const element = container.current;
    const surroundingDialog = element?.closest('dialog') ?? null;
    surroundingDialog?.addEventListener('cancel', closeOnDialogCancel);
    const scroller = fixed ? (element?.closest<HTMLElement>('[data-frame-scroll]') ?? null) : null;
    const openedAt = scroller?.scrollTop ?? 0;
    function closeOnScroll(): void {
      if (scroller !== null && scroller.scrollTop !== openedAt) {
        closeDetachedMenu();
      }
    }
    function closeDetachedMenu(): void {
      if (element?.querySelector('[data-account-menu]')?.contains(document.activeElement) === true)
        button.current?.focus();
      setOpen(false);
    }
    scroller?.addEventListener('scroll', closeOnScroll);
    if (fixed) window.addEventListener('resize', closeDetachedMenu);
    return (): void => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      element?.removeEventListener('keydown', closeOnEscape);
      element?.removeEventListener('focusout', closeOnFocusLeaving);
      element?.removeEventListener('pointerdown', notePointerInside);
      document.removeEventListener('pointerup', notePointerReleased);
      surroundingDialog?.removeEventListener('cancel', closeOnDialogCancel);
      scroller?.removeEventListener('scroll', closeOnScroll);
      window.removeEventListener('resize', closeDetachedMenu);
    };
  }, [open, fixed]);

  return (
    <div ref={container} className={rail ? 'relative mt-2' : 'relative mt-2 min-w-0'}>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`${me.name}, ${t('frame.accountMenu')}`}
        data-frame-control="account"
        {...railTipHandlers(tips, me.name)}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setMenuTop(box.bottom);
          setMenuLeft(rail ? railEdge(event.currentTarget) + 8 : box.left);
          tips?.clear();
          setOpen((value) => !value);
        }}
        className={
          rail
            ? 'flex size-11 items-center justify-center rounded-sm hover:bg-hover'
            : 'flex min-h-11 w-full items-center gap-2.5 rounded-sm ps-2.5 pe-2 text-left hover:bg-hover'
        }
      >
        <span
          aria-hidden="true"
          className="flex size-6 shrink-0 items-center justify-center rounded-full bg-hover text-label text-text"
        >
          {initial}
        </span>
        {rail ? null : <span className="truncate text-strong">{me.name}</span>}
      </button>
      {open ? (
        <div
          id={menuId}
          data-account-menu=""
          style={fixed ? { top: menuTop, left: menuLeft } : undefined}
          className={`${fixed ? 'fixed z-30' : 'absolute top-full left-0 z-20'} mt-1 w-56 rounded-lg border border-border bg-surface p-1 shadow-raised dark:shadow-none dark:border-border-strong`}
        >
          <Link
            to="/settings/profile"
            onClick={() => {
              setOpen(false);
            }}
            className="flex min-h-11 items-center rounded-sm px-2.5 text-small hover:bg-hover desktop:pointer-fine:min-h-8"
          >
            {t('section.settings')}
          </Link>
          <ActionButton
            busy={signing.state === 'busy'}
            onClick={signing.signOut}
            className="flex min-h-11 w-full items-center rounded-sm px-2.5 text-left text-small hover:bg-hover desktop:pointer-fine:min-h-8"
          >
            {signing.state === 'busy' ? t('frame.signingOut') : t('frame.signOut')}
          </ActionButton>
          {signing.state === 'failed' ? (
            <p role="alert" className="px-2.5 py-1 text-small text-danger">
              {t('frame.signOutFailed')}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function useRailTips(rail: boolean): { readonly tips: RailTips | null; readonly tip: RailTip | null } {
  const [tip, setTip] = useState<RailTip | null>(null);
  const pointerMovedAt = useRef<number | null>(null);
  if (!rail && tip !== null) {
    setTip(null);
  }
  const scheduler = useScheduler();
  const pending = useRef<(() => void) | undefined>(undefined);
  function cancel(): void {
    pending.current?.();
    pending.current = undefined;
  }
  useEffect(() => {
    if (!rail) return undefined;
    function clear(): void {
      cancel();
      setTip(null);
    }
    function dismiss(event: KeyboardEvent): void {
      if (event.key === 'Escape') clear();
    }
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    document.addEventListener('keydown', dismiss, options);
    document.addEventListener('pointerdown', clear, options);
    document.addEventListener('click', clear, options);
    window.addEventListener('resize', clear, options);
    return (): void => {
      cancel();
      controller.abort();
    };
  }, [rail]);
  if (!rail) {
    return { tips: null, tip: null };
  }
  return {
    tip,
    tips: {
      show: (label, control): void => {
        cancel();
        const box = control.getBoundingClientRect();
        const scroller = control.closest<HTMLElement>('[data-frame-scroll]');
        setTip({ label, top: box.top + box.height / 2, scrollTop: scroller?.scrollTop ?? 0 });
      },
      point: (label, control, moved): void => {
        const scrollTop = control.closest<HTMLElement>('[data-frame-scroll]')?.scrollTop ?? 0;
        const scrolledSinceMove = pointerMovedAt.current !== null && pointerMovedAt.current !== scrollTop;
        if (moved) pointerMovedAt.current = scrollTop;
        if (moved !== scrolledSinceMove) return;
        cancel();
        pending.current = scheduler.schedule(hintDelay, () => {
          if (!control.isConnected || expanded(control)) return;
          const box = control.getBoundingClientRect();
          setTip({ label, top: box.top + box.height / 2, scrollTop });
        });
      },
      hide: (event): void => {
        cancel();
        if (event.relatedTarget instanceof Element && event.relatedTarget.closest(`#${tipId}`) !== null) {
          return;
        }
        setTip(null);
      },
      clear: (): void => {
        cancel();
        setTip(null);
      },
      scrolled: (scroller): void => {
        cancel();
        if (tip !== null && scroller.scrollTop !== tip.scrollTop) {
          setTip(null);
        }
      },
    },
  };
}

export function Sidebar({
  me,
  counts,
  unread,
  toggle,
  rail = false,
  fixed = false,
  onNavigate,
}: SidebarProps): ReactElement {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const linked = provisionallyLinked(useProvisionalLink(me));
  const { tips, tip } = useRailTips(rail);
  return (
    <div
      data-frame-scroll=""
      onScroll={(event) => {
        tips?.scrolled(event.currentTarget);
      }}
      className="flex h-full flex-col overflow-y-auto bg-sidebar px-2.5 py-3"
    >
      <div data-sidebar-top="" className="flex h-11 shrink-0 items-center gap-2">
        {toggle === null ? null : toggle(railTipHandlers(tips, t('frame.expandSidebar')))}
        {rail ? null : <EmblemSlot unread={unread} className="font-serif text-heading" />}
      </div>
      <AccountMenu key={rail ? 'rail' : 'sidebar'} me={me} tips={tips} fixed={fixed} />
      <nav aria-label={t('frame.navigation')} className="mt-4">
        <ul className="flex flex-col gap-0.5">
          {roleSections[me.role]
            .filter((section) => reachable(me, section.to, linked))
            .map((section) => (
              <SidebarItem
                key={section.key}
                section={section}
                count={counts[section.key] ?? 0}
                current={isCurrent(section, pathname)}
                onNavigate={onNavigate}
                tips={tips}
              />
            ))}
        </ul>
        <ul className="mt-4 flex flex-col gap-0.5 border-t border-border pt-4">
          {trailingSections
            .filter((section) => reachable(me, section.to))
            .map((section) => (
              <SidebarItem
                key={section.key}
                section={section}
                count={counts[section.key] ?? 0}
                current={isCurrent(section, pathname)}
                onNavigate={onNavigate}
                tips={tips}
              />
            ))}
        </ul>
      </nav>
      {tip === null ? null : (
        <span
          id={tipId}
          aria-hidden="true"
          data-rail-tip=""
          style={{ top: tip.top }}
          onPointerLeave={tips?.clear}
          className="fixed left-(--container-rail) z-30 ml-2 -translate-y-1/2 rounded-sm bg-text px-2 py-1 text-small whitespace-nowrap text-bg before:absolute before:inset-y-0 before:right-full before:w-5"
        >
          {tip.label}
        </span>
      )}
    </div>
  );
}
