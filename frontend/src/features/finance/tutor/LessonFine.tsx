import { type ReactElement, type RefObject, useState } from 'react';
import { returnFocusTo } from '../../../components/ui/Dialog.tsx';
import { FocusedNotice, LiveNotice } from '../../../components/ui/LiveNotice.tsx';
import { DelayedLoading, LoadFailed } from '../../../components/ui/LoadState.tsx';
import { asApiError } from '../../../lib/api/client.ts';
import { useFeatureTexts } from '../../../lib/i18n/featureTexts.ts';
import { useLessonFinance } from './lesson/api.ts';
import { Operation, type Outcome } from './Operation.tsx';
import type { Hold, Snapshot } from './draft.ts';
import { financeTextLoaders } from './texts.ts';

export function LessonFine({
  lessonId,
  open,
  onClose,
  returnFocus,
}: {
  readonly lessonId: string;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly returnFocus: RefObject<HTMLElement | null>;
}): ReactElement | null {
  const query = useLessonFinance(lessonId);
  const texts = useFeatureTexts('finance', financeTextLoaders);
  const [held, remember] = useState<Hold>();
  const [notice, setNotice] = useState<Outcome | null>(null);
  const [saved, setSaved] = useState<Snapshot | null>(null);

  if (!open && saved !== null) setSaved(null);
  if (!open)
    return notice === null ? null : notice.focus ? (
      <FocusedNotice message={notice.message} />
    ) : (
      <LiveNotice message={notice.message} />
    );
  if (!texts.ready)
    return texts.failed ? <LoadFailed error={asApiError(undefined)} onRetry={texts.retry} /> : <DelayedLoading />;
  if (query.data === undefined) return <DelayedLoading />;
  if (saved === null) {
    setSaved({ kind: 'penalty', card: null, entry: null, lessons: query.data.fineable_lessons });
    return null;
  }
  return (
    <Operation
      fixed
      snapshot={saved}
      liveLessons={query.data.fineable_lessons}
      held={held}
      remember={remember}
      returnFocus={returnFocus}
      finish={(result) => {
        if (result?.focus !== true)
          window.requestAnimationFrame(() => {
            returnFocusTo(returnFocus.current);
          });
        setNotice(result);
        onClose();
      }}
    />
  );
}
