import { useQuery } from '@tanstack/react-query';
import { type ReactElement, type RefObject, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ModalDialog } from '../../components/ui/Dialog.tsx';
import {
  ActionButton,
  FormActions,
  FormAlert,
  fieldClass,
  primaryButtonClass,
  quietButtonClass,
} from '../../components/ui/Form.tsx';
import { DelayedLoading } from '../../components/ui/LoadState.tsx';
import { useApiClient } from '../../lib/api/client.ts';
import { cutToCodePoints, limits } from '../builder/blocks.ts';
import { type TaskPlace, asBankRefusal, bankNodesKey, fetchNodes, saveBlockToBank } from './api.ts';
import { type Place, type PlaceField, choose, sourcePlace } from './nodes.ts';
import { PlaceFields, type PlaceProblems, placeFieldId } from './PlaceFields.tsx';
import { bankRefusalText } from './refusals.ts';

export interface SavedToBank {
  readonly id: string;
  readonly title: string;
}

export interface SaveToBankTarget {
  readonly templateId: string;
  readonly blockId: string;
  readonly position: number;
  readonly prompt: string;
  readonly sourceTopicId: string | null;
}

const placeFields: readonly { readonly field: PlaceField; readonly path: string }[] = [
  { field: 'subjectId', path: 'subject_id' },
  { field: 'sectionId', path: 'section_id' },
  { field: 'topicId', path: 'topic_id' },
  { field: 'examId', path: 'exam_id' },
  { field: 'part', path: 'part' },
  { field: 'line', path: 'line' },
];

function firstLine(text: string): string {
  const line = text
    .split('\n')
    .map((entry) => entry.replace(/[#>*_`[\]()!-]+/g, ' ').trim())
    .find((entry) => entry !== '');
  return cutToCodePoints((line ?? '').replace(/\s+/g, ' '), limits.title);
}

function taskPlace(place: Place): TaskPlace | null {
  if (place.subjectId === null || place.sectionId === null || place.topicId === null) {
    return null;
  }
  return {
    subjectId: place.subjectId,
    sectionId: place.sectionId,
    topicId: place.topicId,
    examId: place.examId,
    part: place.examId === null ? null : place.part,
    line: place.examId === null ? null : place.line,
  };
}

function SaveForm({
  target,
  headingId,
  titleField,
  lastPlace,
  busy,
  onBusy,
  onCancel,
  onSaved,
}: {
  readonly target: SaveToBankTarget;
  readonly headingId: string;
  readonly titleField: RefObject<HTMLInputElement | null>;
  readonly lastPlace: Place;
  readonly busy: boolean;
  readonly onBusy: (busy: boolean) => void;
  readonly onCancel: () => void;
  readonly onSaved: (saved: SavedToBank, place: Place) => void;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const prefix = useId();
  const titleProblemId = `${prefix}-title-problem`;
  const sentenceId = `${prefix}-sentence`;
  const [title, setTitle] = useState(() => firstLine(target.prompt));
  const [editedPlace, setPlace] = useState<Place | null>(null);
  const [titleProblem, setTitleProblem] = useState<string | null>(null);
  const [problems, setProblems] = useState<PlaceProblems>({});
  const [alert, setAlert] = useState<string | null>(null);
  const nodes = useQuery({
    queryKey: bankNodesKey,
    queryFn: ({ signal }) => fetchNodes(client, signal),
    retry: false,
  });

  const place = editedPlace ?? sourcePlace(nodes.data ?? [], target.sourceTopicId, lastPlace);

  function focusFirst(nextTitle: string | null, nextProblems: PlaceProblems): void {
    if (nextTitle !== null) {
      titleField.current?.focus();
      return;
    }
    const field = placeFields.find((entry) => nextProblems[entry.field] !== undefined);
    if (field !== undefined) {
      document.getElementById(placeFieldId(prefix, field.field))?.focus();
    }
  }

  async function submit(): Promise<void> {
    if (nodes.data === undefined) return;
    setAlert(null);
    const blank = title.trim() === '' ? t('bank.save.blankTitle') : null;
    const missing: PlaceProblems = {
      ...(place.subjectId === null ? { subjectId: t('bank.editor.chooseSubject') } : {}),
      ...(place.sectionId === null ? { sectionId: t('bank.editor.chooseSection') } : {}),
      ...(place.topicId === null ? { topicId: t('bank.editor.chooseTopic') } : {}),
    };
    setTitleProblem(blank);
    setProblems(missing);
    const chosen = taskPlace(place);
    if (blank !== null || chosen === null) {
      focusFirst(blank, missing);
      return;
    }
    onBusy(true);
    try {
      const task = await saveBlockToBank(client, target.templateId, target.blockId, {
        title: title.trim(),
        place: chosen,
      });
      onSaved({ id: task.id, title: task.title }, place);
    } catch (thrown: unknown) {
      const refusal = asBankRefusal(thrown);
      const titleCode = refusal.error.fieldCode('title');
      const fieldTitle = titleCode === undefined ? null : t(`fieldErrors.${titleCode}`);
      const fieldPlace: PlaceProblems = {};
      for (const entry of placeFields) {
        const code = refusal.error.fieldCode(entry.path);
        if (code !== undefined) {
          fieldPlace[entry.field] = t(`fieldErrors.${code}`);
        }
      }
      if (refusal.error.status === 422 && (fieldTitle !== null || Object.keys(fieldPlace).length > 0)) {
        setTitleProblem(fieldTitle);
        setProblems(fieldPlace);
        focusFirst(fieldTitle, fieldPlace);
      } else {
        setAlert(bankRefusalText(t, refusal));
      }
    } finally {
      onBusy(false);
    }
  }

  return (
    <form
      noValidate
      aria-describedby={sentenceId}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="flex flex-col gap-4"
    >
      <h2 id={headingId} className="font-serif text-title">
        {t('bank.save.heading', { position: target.position })}
      </h2>
      {alert === null ? null : <FormAlert>{alert}</FormAlert>}
      <div className="flex flex-col gap-1">
        <label htmlFor={`${prefix}-title`} className="text-strong">
          {t('bank.save.title')}
        </label>
        <input
          ref={titleField}
          id={`${prefix}-title`}
          type="text"
          dir="auto"
          value={title}
          aria-invalid={titleProblem === null ? undefined : true}
          aria-describedby={titleProblem === null ? undefined : titleProblemId}
          onChange={(event) => {
            setTitle(cutToCodePoints(event.target.value, limits.title));
          }}
          className={fieldClass}
        />
        {titleProblem === null ? null : (
          <p id={titleProblemId} className="text-small text-danger">
            {titleProblem}
          </p>
        )}
      </div>
      {nodes.data === undefined ? (
        nodes.isError ? (
          <FormAlert>{bankRefusalText(t, asBankRefusal(nodes.error))}</FormAlert>
        ) : (
          <DelayedLoading />
        )
      ) : (
        <PlaceFields
          prefix={prefix}
          nodes={nodes.data}
          place={place}
          problems={problems}
          onChange={(field, value) => {
            setPlace(choose(place, field, value));
          }}
        />
      )}
      <p id={sentenceId} className="text-text-muted">
        {t('bank.save.sentence')}
      </p>
      <FormActions>
        <ActionButton type="submit" busy={busy} unavailable={nodes.data === undefined} className={primaryButtonClass}>
          {t('bank.save.submit')}
        </ActionButton>
        <ActionButton busy={false} onClick={onCancel} className={quietButtonClass}>
          {t('bank.save.cancel')}
        </ActionButton>
      </FormActions>
    </form>
  );
}

export function SaveToBankDialog({
  target,
  textsReady,
  lastPlace,
  returnFocus,
  onClose,
  onSaved,
}: {
  readonly target: SaveToBankTarget | null;
  readonly textsReady: boolean;
  readonly lastPlace: Place;
  readonly returnFocus: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
  readonly onSaved: (saved: SavedToBank, place: Place) => void;
}): ReactElement {
  const headingId = useId();
  const titleField = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <ModalDialog
      open={target !== null && textsReady}
      busy={busy}
      labelledBy={headingId}
      returnFocus={returnFocus}
      initialFocus={titleField}
      onClose={onClose}
    >
      {target === null || !textsReady ? null : (
        <SaveForm
          key={target.blockId}
          target={target}
          headingId={headingId}
          titleField={titleField}
          lastPlace={lastPlace}
          busy={busy}
          onBusy={setBusy}
          onCancel={onClose}
          onSaved={onSaved}
        />
      )}
    </ModalDialog>
  );
}
