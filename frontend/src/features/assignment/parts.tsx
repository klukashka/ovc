import { type ReactElement, type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useScheduler } from '../../app/clock.ts';
import { type PaletteColour, paletteDotClass } from '../../components/ui/palette.ts';
import {
  ArrowLeftIcon,
  ArrowUpIcon,
  CheckIcon,
  ClockIcon,
  DashIcon,
  DocumentIcon,
  TaskIcon,
  WarningIcon,
} from '../../components/ui/icons.tsx';
import { StatusPill } from '../../components/ui/StatusPill.tsx';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { formatDateTime } from '../../lib/format/dates.ts';
import { calendarDayHint } from '../../lib/format/relative.ts';
import type { SubmissionStatus } from './api.ts';
import { type StudentStateWord, stateTones, studentStateWord } from './states.ts';

function isPaletteColour(value: string | null): value is PaletteColour {
  return value !== null && Object.keys(paletteDotClass).includes(value);
}

const nowRefreshMilliseconds = 60_000;

const stateIcons: Readonly<Record<StudentStateWord, ReactNode>> = {
  todo: <TaskIcon />,
  dueSoon: <ClockIcon />,
  overdue: <WarningIcon />,
  inProgress: <DocumentIcon />,
  submitted: <ArrowUpIcon />,
  submittedLate: <ClockIcon />,
  returned: <ArrowLeftIcon />,
  checked: <CheckIcon />,
  closed: <DashIcon />,
};

export function useNow(): number {
  const scheduler = useScheduler();
  const [now, setNow] = useState(() => scheduler.wallClock());
  useEffect(
    () =>
      scheduler.schedule(nowRefreshMilliseconds, () => {
        setNow(scheduler.wallClock());
      }),
    [scheduler, now],
  );
  return now;
}

export function TutorName({ name, colour }: { readonly name: string; readonly colour: string | null }): ReactElement {
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-2">
      {isPaletteColour(colour) ? (
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${paletteDotClass[colour]}`} />
      ) : null}
      <span dir="auto" className="min-w-0 break-words">
        {name}
      </span>
    </span>
  );
}

export function DeadlineHint({
  deadline,
  now,
}: {
  readonly deadline: string | null;
  readonly now: number;
}): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  if (deadline === null) {
    return <span>{t('assignment.list.noDeadline')}</span>;
  }
  return (
    <span>
      {formatDateTime(deadline, me.language, me.timezone)}{' '}
      <span className="text-text-muted">({calendarDayHint(deadline, me.language, me.timezone, now)})</span>
    </span>
  );
}

export function StateLabel({
  status,
  deadline,
  late,
  now,
}: {
  readonly status: SubmissionStatus;
  readonly deadline: string | null;
  readonly late: boolean;
  readonly now: number;
}): ReactElement {
  const { t } = useTranslation();
  const word = studentStateWord(status, deadline, late, now);
  return <StatusPill tone={stateTones[word]} icon={stateIcons[word]} label={t(`assignment.states.${word}`)} />;
}

export function ReclaimCue(): ReactElement {
  const { t } = useTranslation();
  return <span className="text-small text-text-muted">{t('assignment.cue')}</span>;
}
