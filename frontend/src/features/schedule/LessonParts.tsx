import type { TFunction } from 'i18next';
import { type ReactElement, createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { CalendarIcon, CheckIcon, CrossIcon, DashIcon } from '../../components/ui/icons.tsx';
import { type PillTone, StatusPill } from '../../components/ui/StatusPill.tsx';
import { paletteDotClass, paletteEdgeClass } from '../../components/ui/palette.ts';
import type { Language } from '../../lib/i18n/resources.ts';
import type { CalendarAudience, CalendarItem, LessonStatus } from './api.ts';
import { formatClock } from './calendarFormat.ts';

interface LessonState {
  readonly status: LessonStatus;
  readonly took_place: boolean;
}

function statusToneOf({ status, took_place }: LessonState): string {
  switch (status) {
    case 'scheduled':
      return 'text-info';
    case 'live':
      return 'text-live';
    case 'ended':
      return took_place ? 'text-success' : 'text-text-muted';
    case 'cancelled':
      return 'text-danger';
  }
}

function pillToneOf({ status, took_place }: LessonState): PillTone {
  switch (status) {
    case 'scheduled':
      return 'info';
    case 'live':
      return 'live';
    case 'ended':
      return took_place ? 'success' : 'muted';
    case 'cancelled':
      return 'danger';
  }
}

function shownStatusWord(t: TFunction, { status, took_place }: LessonState): string | null {
  if (status === 'scheduled') {
    return null;
  }
  return status === 'ended' && !took_place ? t('lesson.didNotTakePlace') : t(`lesson.status.${status}`);
}

function StatusIcon({ status, took_place }: LessonState): ReactElement {
  switch (status) {
    case 'scheduled':
      return <CalendarIcon size={12} />;
    case 'live':
      return <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-live motion-safe:animate-pulse" />;
    case 'ended':
      return took_place ? <CheckIcon size={12} /> : <DashIcon size={12} />;
    case 'cancelled':
      return <CrossIcon size={12} />;
  }
}

export const LessonFocusContext = createContext<(lesson: string) => void>(() => undefined);

export type BlockLayout = 'stacked' | 'fill' | 'short' | 'compact';

const compactTime: Readonly<Record<LessonStatus, string>> = {
  scheduled: 'shrink-0 text-label font-medium',
  live: 'shrink-0 text-label font-medium',
  ended: 'shrink-0 text-label font-medium',
  cancelled: 'shrink-0 text-label font-medium line-through',
};

export function LessonTitle({
  title,
  cancelled,
}: {
  readonly title: string;
  readonly cancelled: boolean;
}): ReactElement {
  return (
    <span
      dir="auto"
      className={
        cancelled ? 'block break-words whitespace-pre-line line-through' : 'block break-words whitespace-pre-line'
      }
    >
      {title}
    </span>
  );
}

export function audienceLabel(t: TFunction, audience: CalendarAudience): string {
  if (audience.label !== null) {
    return audience.label;
  }
  return audience.label_kind === null ? '' : t(`lesson.${audience.label_kind}`);
}

export function LessonStatusWord({
  lesson,
  tinted = false,
  look = 'pill',
}: {
  readonly lesson: LessonState;
  readonly tinted?: boolean;
  readonly look?: 'pill' | 'word';
}): ReactElement | null {
  const { t } = useTranslation();
  const word = shownStatusWord(t, lesson);
  if (word === null) {
    return null;
  }
  if (look === 'pill') {
    return (
      <StatusPill
        tone={pillToneOf(lesson)}
        icon={<StatusIcon status={lesson.status} took_place={lesson.took_place} />}
        label={word}
      />
    );
  }
  return (
    <span className={`inline-flex items-center gap-1.5 text-small ${tinted ? 'text-text' : statusToneOf(lesson)}`}>
      <StatusIcon status={lesson.status} took_place={lesson.took_place} />
      {word}
    </span>
  );
}

export function LessonMovedWord({ moved }: { readonly moved: boolean }): ReactElement | null {
  const { t } = useTranslation();
  return moved ? <span className="text-small text-text-muted">{t('lesson.moved')}</span> : null;
}

const statusText: Readonly<Record<LessonStatus, string>> = {
  scheduled: 'text-text',
  live: 'text-text',
  ended: 'text-text',
  cancelled: 'text-text-muted',
};

export function TutorLabel({ item }: { readonly item: CalendarItem }): ReactElement | null {
  if (item.tutor === null) {
    return null;
  }
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {item.tutor.colour === null ? null : (
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${paletteDotClass[item.tutor.colour]}`} />
      )}
      <span dir="auto" className="truncate">
        {item.tutor.name}
      </span>
    </span>
  );
}

const bidiControls = /[\u202A-\u202E\u2066-\u2069]/g;

function isolated(text: string): string {
  return `\u2068${text.replace(bidiControls, '')}\u2069`;
}

function primaryLabel(t: TFunction, item: CalendarItem): string {
  return item.tutor === null ? audienceLabel(t, item.audience) : item.title;
}

function tooltipOf(t: TFunction, item: CalendarItem, times: string): string {
  const audience = audienceLabel(t, item.audience);
  const status = shownStatusWord(t, item);
  return [
    times,
    isolated(item.title),
    audience === '' ? null : isolated(audience),
    item.tutor === null ? null : isolated(item.tutor.name),
    status,
    item.moved ? t('lesson.moved') : null,
  ]
    .filter((part): part is string => part !== null)
    .join(' · ');
}

const blockSurface: Readonly<Record<LessonStatus, string>> = {
  scheduled: 'bg-surface',
  live: 'bg-live-tint',
  ended: 'bg-surface',
  cancelled: 'bg-surface',
};

const lessonTint = {
  clay: 'bg-clay/10',
  slate: 'bg-slate/10',
  moss: 'bg-moss/10',
  plum: 'bg-plum/10',
  ochre: 'bg-ochre/10',
  teal: 'bg-teal/10',
  rust: 'bg-rust/10',
  ink: 'bg-ink/10',
};

function surfaceOf(item: CalendarItem): string {
  return item.status === 'scheduled' && item.audience.colour !== null
    ? lessonTint[item.audience.colour]
    : blockSurface[item.status];
}

function edgeOf(item: CalendarItem): string {
  return item.audience.colour === null ? 'border-l-border-strong' : paletteEdgeClass[item.audience.colour];
}

function GridStatusIcon({ item }: { readonly item: CalendarItem }): ReactElement | null {
  if (item.status === 'scheduled') {
    return null;
  }
  return (
    <span aria-hidden="true" data-part="status" className={`inline-flex shrink-0 items-center ${statusToneOf(item)}`}>
      <StatusIcon status={item.status} took_place={item.took_place} />
    </span>
  );
}

function HiddenDetails({ item, times }: { readonly item: CalendarItem; readonly times: string }): ReactElement {
  const { t } = useTranslation();
  return (
    <span className="sr-only">
      {times} <LessonTitle title={item.title} cancelled={item.status === 'cancelled'} />{' '}
      {audienceLabel(t, item.audience)} {item.tutor?.name ?? ''} {shownStatusWord(t, item) ?? ''}{' '}
      {item.moved ? t('lesson.moved') : ''}
    </span>
  );
}

function CompactBlock({
  item,
  times,
  start,
}: {
  readonly item: CalendarItem;
  readonly times: string;
  readonly start: string;
}): ReactElement {
  const { t } = useTranslation();
  const focused = useContext(LessonFocusContext);
  return (
    <Link
      onFocus={() => {
        focused(item.id);
      }}
      to={`/lessons/${encodeURIComponent(item.id)}`}
      data-layout="compact"
      data-lesson-id={item.id}
      data-status={item.status}
      title={tooltipOf(t, item, times)}
      data-hint={tooltipOf(t, item, times)}
      className={`flex h-full min-w-0 items-center gap-1 overflow-hidden rounded-sm border border-l-4 border-border px-1 whitespace-nowrap hover:border-border-strong ${surfaceOf(item)} ${edgeOf(item)} ${statusText[item.status]}`}
    >
      <GridStatusIcon item={item} />
      <span aria-hidden="true" dir="auto" data-part="label" className="min-w-0 truncate text-label font-medium">
        {primaryLabel(t, item)}
      </span>
      <span aria-hidden="true" className="shrink-0 text-label text-text-muted">
        ·
      </span>
      <span aria-hidden="true" data-part="time" className={compactTime[item.status]}>
        {start}
      </span>
      <HiddenDetails item={item} times={times} />
    </Link>
  );
}

function ShortBlock({ item, times }: { readonly item: CalendarItem; readonly times: string }): ReactElement {
  const { t } = useTranslation();
  const focused = useContext(LessonFocusContext);
  return (
    <Link
      onFocus={() => {
        focused(item.id);
      }}
      to={`/lessons/${encodeURIComponent(item.id)}`}
      data-layout="short"
      data-lesson-id={item.id}
      data-status={item.status}
      title={tooltipOf(t, item, times)}
      data-hint={tooltipOf(t, item, times)}
      className={`flex h-full min-w-0 flex-col overflow-hidden rounded-sm border border-l-4 border-border px-2 text-small hover:border-border-strong ${item.moved ? '' : 'gap-0.5 py-0.5'} ${surfaceOf(item)} ${edgeOf(item)} ${statusText[item.status]}`}
    >
      <span aria-hidden="true" className="flex min-w-0 items-center gap-1">
        <GridStatusIcon item={item} />
        <span dir="auto" data-part="label" className="min-w-0 truncate text-strong">
          {primaryLabel(t, item)}
        </span>
      </span>
      <span aria-hidden="true" data-part="time" className="shrink-0 truncate text-label font-medium text-text-muted">
        {times}
      </span>
      {item.moved ? (
        <span aria-hidden="true" data-part="moved" className="shrink-0 truncate text-label text-text-muted">
          {t('lesson.moved')}
        </span>
      ) : null}
      <HiddenDetails item={item} times={times} />
    </Link>
  );
}

function GridMarks({ item }: { readonly item: CalendarItem }): ReactElement | null {
  const { t } = useTranslation();
  const word = shownStatusWord(t, item);
  if (word === null && !item.moved) {
    return null;
  }
  return (
    <span className="flex min-w-0 shrink-0 items-center gap-1.5 whitespace-nowrap">
      {word === null ? null : (
        <span
          data-part="word"
          className={`flex min-w-0 items-center gap-1 ${item.status === 'live' ? 'text-text' : statusToneOf(item)}`}
        >
          <StatusIcon status={item.status} took_place={item.took_place} />
          <span className="truncate">{word}</span>
        </span>
      )}
      {item.moved ? (
        <span data-part="moved" className="min-w-0 truncate text-text-muted">
          {t('lesson.moved')}
        </span>
      ) : null}
    </span>
  );
}

function FillBlock({ item, times }: { readonly item: CalendarItem; readonly times: string }): ReactElement {
  const { t } = useTranslation();
  const focused = useContext(LessonFocusContext);
  return (
    <Link
      onFocus={() => {
        focused(item.id);
      }}
      to={`/lessons/${encodeURIComponent(item.id)}`}
      data-layout="fill"
      data-lesson-id={item.id}
      data-status={item.status}
      title={tooltipOf(t, item, times)}
      data-hint={tooltipOf(t, item, times)}
      className={`flex h-full min-w-0 flex-col overflow-hidden rounded-sm border border-l-4 border-border px-2 text-small hover:border-border-strong ${surfaceOf(item)} ${edgeOf(item)} ${statusText[item.status]}`}
    >
      <span className="flex min-w-0 items-center gap-1">
        <GridStatusIcon item={item} />
        <span dir="auto" data-part="label" className="min-w-0 truncate text-strong">
          {item.tutor === null ? (
            audienceLabel(t, item.audience)
          ) : (
            <span className={item.status === 'cancelled' ? 'line-through' : undefined}>{item.title}</span>
          )}
        </span>
      </span>
      <span data-part="time" className="shrink-0 truncate text-label font-medium text-text-muted">
        {times}
      </span>
      {item.tutor === null ? (
        <span
          dir="auto"
          data-part="title"
          className={`shrink-0 truncate ${item.status === 'cancelled' ? 'line-through' : ''}`}
        >
          {item.title}
        </span>
      ) : (
        <>
          <TutorLabel item={item} />
          <span className="sr-only">{audienceLabel(t, item.audience)}</span>
        </>
      )}
      <GridMarks item={item} />
    </Link>
  );
}

export function LessonBlock({
  item,
  language,
  timeZone,
  layout = 'stacked',
}: {
  readonly item: CalendarItem;
  readonly language: Language;
  readonly timeZone: string;
  readonly layout?: BlockLayout;
}): ReactElement {
  const { t } = useTranslation();
  const struck = item.status === 'cancelled';
  const start = formatClock(item.starts_at, language, timeZone);
  const times = t('lesson.timeRange', { start, end: formatClock(item.ends_at, language, timeZone) });
  const focused = useContext(LessonFocusContext);
  if (layout === 'compact') {
    return <CompactBlock item={item} times={times} start={start} />;
  }
  if (layout === 'short') {
    return <ShortBlock item={item} times={times} />;
  }
  if (layout === 'fill') {
    return <FillBlock item={item} times={times} />;
  }
  return (
    <Link
      onFocus={() => {
        focused(item.id);
      }}
      to={`/lessons/${encodeURIComponent(item.id)}`}
      data-layout={layout}
      data-lesson-id={item.id}
      data-status={item.status}
      className={`flex min-h-11 min-w-0 flex-col gap-0.5 overflow-hidden rounded-sm border border-l-4 border-border px-2 py-0.5 text-small hover:border-border-strong ${surfaceOf(item)} ${edgeOf(item)} ${statusText[item.status]}`}
    >
      <span className="text-label font-medium text-text-muted">{times}</span>
      <span className="text-strong">
        <LessonTitle title={item.title} cancelled={struck} />
      </span>
      <span dir="auto" className="truncate text-text-muted">
        {audienceLabel(t, item.audience)}
      </span>
      <TutorLabel item={item} />
      <LessonStatusWord lesson={item} tinted={item.status === 'live'} look="word" />
      <LessonMovedWord moved={item.moved} />
    </Link>
  );
}
