import { useQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { SelectChevron, selectClass } from '../../components/ui/Form.tsx';
import { useApiClient } from '../../lib/api/client.ts';
import { type BankNode, type StructureLine, examStructureKey, fetchExamStructure } from './api.ts';
import {
  type Place,
  type PlaceField,
  type SectionScope,
  examChoices,
  lineChoices,
  partChoices,
  sectionChoices,
  selectedNumbers,
  sharedChoices,
  subjectChoices,
  topicChoices,
} from './nodes.ts';

export interface Choice {
  readonly value: string;
  readonly label: string;
}

const partRange = { min: 1, max: 3 };
const lineRange = { min: 1, max: 40 };

function range(bounds: { readonly min: number; readonly max: number }): readonly number[] {
  return Array.from({ length: bounds.max - bounds.min + 1 }, (_, index) => bounds.min + index);
}

export function NodeSelect({
  id,
  label,
  value,
  choices,
  emptyLabel,
  problemId,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string | null;
  readonly choices: readonly Choice[];
  readonly emptyLabel: string;
  readonly problemId?: string | undefined;
  readonly onChange: (value: string | null) => void;
}): ReactElement {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-small text-text-muted">
        {label}
      </label>
      <span className="relative">
        <select
          id={id}
          value={value ?? ''}
          aria-invalid={problemId === undefined ? undefined : true}
          aria-describedby={problemId}
          onChange={(event) => {
            onChange(event.target.value === '' ? null : event.target.value);
          }}
          className={selectClass}
        >
          <option value="">{emptyLabel}</option>
          {choices.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </select>
        <SelectChevron />
      </span>
    </div>
  );
}

function withCurrent(
  choices: readonly BankNode[],
  nodes: readonly BankNode[],
  current: string | null,
): readonly Choice[] {
  const offered = choices.map((node) => ({ value: node.id, label: node.name }));
  if (current === null || offered.some((choice) => choice.value === current)) {
    return offered;
  }
  const kept = nodes.find((node) => node.id === current);
  return kept === undefined ? offered : [...offered, { value: kept.id, label: kept.name }];
}

export interface PlaceChoices {
  readonly subjects: readonly Choice[];
  readonly exams: readonly Choice[];
  readonly sections: readonly Choice[];
  readonly topics: readonly Choice[];
  readonly parts: readonly Choice[];
  readonly lines: readonly Choice[];
}

function numberChoices(numbers: readonly number[], label: (number: number) => string): readonly Choice[] {
  return numbers.map((number) => ({ value: String(number), label: label(number) }));
}

export function useExamStructure(place: Place, enabled = true): readonly StructureLine[] {
  const client = useApiClient();
  const examId = place.examId;
  const subjectId = place.subjectId;
  const structure = useQuery({
    queryKey: examStructureKey(examId ?? '', subjectId ?? ''),
    queryFn: ({ signal }) => fetchExamStructure(client, examId ?? '', subjectId ?? '', signal),
    enabled: enabled && examId !== null && subjectId !== null,
    retry: false,
  });
  return structure.data ?? [];
}

export function usePlaceChoices(
  nodes: readonly BankNode[],
  place: Place,
  scope: SectionScope,
  shared = false,
): PlaceChoices {
  const { t } = useTranslation();
  const structure = useExamStructure(place, !shared);
  const listed = shared ? sharedChoices(nodes, place) : null;
  const parts = structure.length === 0 ? range(partRange) : partChoices(structure);
  const lines = structure.length === 0 ? range(lineRange) : lineChoices(structure, place.part);
  return {
    subjects: withCurrent(subjectChoices(nodes), nodes, place.subjectId),
    exams: withCurrent(listed?.exams ?? examChoices(nodes, place), nodes, place.examId),
    sections: withCurrent(sectionChoices(nodes, place, scope), nodes, place.sectionId),
    topics: withCurrent(topicChoices(nodes, place), nodes, place.topicId),
    parts: numberChoices(listed?.parts ?? selectedNumbers(parts, scope === 'any' ? place.part : null), (number) =>
      t('bank.partNumber', { number }),
    ),
    lines: numberChoices(listed?.lines ?? selectedNumbers(lines, scope === 'any' ? place.line : null), (number) =>
      t('bank.lineNumber', { number }),
    ),
  };
}

export type PlaceProblems = Partial<Record<PlaceField, string>>;

export function placeFieldId(prefix: string, field: PlaceField): string {
  return `${prefix}-${field}`;
}

function Problem({ id, message }: { readonly id: string; readonly message: string | undefined }): ReactElement | null {
  return message === undefined ? null : (
    <p id={id} className="text-small text-danger">
      {message}
    </p>
  );
}

export function PlaceFields({
  prefix,
  nodes,
  place,
  problems,
  onChange,
}: {
  readonly prefix: string;
  readonly nodes: readonly BankNode[];
  readonly place: Place;
  readonly problems: PlaceProblems;
  readonly onChange: (field: PlaceField, value: string | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const choices = usePlaceChoices(nodes, place, 'matching');
  const notChosen = t('bank.editor.notChosen');

  function field(name: PlaceField, label: string, options: readonly Choice[], emptyLabel: string): ReactElement {
    const id = placeFieldId(prefix, name);
    const problemId = `${id}-problem`;
    const message = problems[name];
    const value =
      name === 'part' || name === 'line' ? (place[name] === null ? null : String(place[name])) : place[name];
    return (
      <div className="flex flex-col gap-1">
        <NodeSelect
          id={id}
          label={label}
          value={value}
          choices={options}
          emptyLabel={emptyLabel}
          problemId={message === undefined ? undefined : problemId}
          onChange={(next) => {
            onChange(name, next);
          }}
        />
        <Problem id={problemId} message={message} />
      </div>
    );
  }

  const optional = (label: string): string => `${label} ${t('bank.editor.optional')}`;
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-2 text-strong">{t('bank.editor.place')}</legend>
      <div className="grid gap-4 tablet:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3">
          {field('subjectId', t('bank.subject'), choices.subjects, notChosen)}
          {field('sectionId', t('bank.section'), choices.sections, notChosen)}
          {field('topicId', t('bank.topic'), choices.topics, notChosen)}
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          {field('examId', optional(t('bank.exam')), choices.exams, t('bank.noExam'))}
          {place.examId === null ? null : (
            <>
              {field('part', optional(t('bank.part')), choices.parts, notChosen)}
              {field('line', optional(t('bank.line')), choices.lines, notChosen)}
            </>
          )}
        </div>
      </div>
    </fieldset>
  );
}
