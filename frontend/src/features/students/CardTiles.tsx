import type { ReactElement } from 'react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { actionClass } from '../../components/ui/Actions.tsx';
import { LessonIcon } from '../../components/ui/icons.tsx';
import { pageHeading, useFocusAfterRemovedControl } from '../../components/ui/liveRows.ts';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { lessonWhen } from '../schedule/LessonList.tsx';
import type { StudentCardDetail } from './api.ts';
import { GroupDots } from './GroupDots.tsx';

function Tile({ title, children }: { readonly title: string; readonly children: ReactElement }): ReactElement {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-border py-2 tablet:flex-col tablet:justify-start tablet:rounded-action tablet:border tablet:bg-surface tablet:p-3"
    >
      <h2 id={headingId} className="text-label text-text-muted">
        {title}
      </h2>
      {children}
    </section>
  );
}

function OpenLessonLink({ lessonId }: { readonly lessonId: string }): ReactElement {
  const { t } = useTranslation();
  const link = useFocusAfterRemovedControl<HTMLAnchorElement>(pageHeading);
  return (
    <Link
      ref={link}
      to={`/lessons/${encodeURIComponent(lessonId)}`}
      aria-label={t('studentCard.openLesson')}
      className={`${actionClass} whitespace-nowrap`}
    >
      <LessonIcon />
      {t('studentCard.openLessonShort')}
    </Link>
  );
}

function LessonTile({ card }: { readonly card: StudentCardDetail }): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const current = card.current_lesson;
  if (current?.status === 'live') {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex min-w-0 flex-col">
          <span className="inline-flex items-center gap-1.5 text-live">
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-live" />
            {t('studentCard.liveNow')}
          </span>
          <span className="tabular">{lessonWhen(t, current, me)}</span>
        </span>
        <OpenLessonLink lessonId={current.id} />
      </div>
    );
  }
  const shown = current ?? card.next_lessons[0];
  if (shown === undefined) {
    return <p>{t('studentCard.noLessons')}</p>;
  }
  return <p className="tabular">{lessonWhen(t, shown, me)}</p>;
}

export function CardTiles({ card }: { readonly card: StudentCardDetail }): ReactElement | null {
  const { t } = useTranslation();
  if (card.state === 'invited') {
    return null;
  }
  return (
    <div data-part="card-tiles" className="grid tablet:grid-cols-3 tablet:gap-3">
      <Tile title={t('studentCard.tileLesson')}>
        <LessonTile card={card} />
      </Tile>
      <Tile title={t('studentCard.tileWork')}>
        <p>
          {card.open_assignments === 0
            ? t('studentCard.noOpenWork')
            : t('studentCard.openWork', { open: card.open_assignments, checking: card.awaiting_review })}
        </p>
      </Tile>
      <Tile title={t('studentCard.tileGroups')}>
        {card.groups.length === 0 ? <p>{t('studentCard.noGroups')}</p> : <GroupDots groups={card.groups} />}
      </Tile>
    </div>
  );
}
