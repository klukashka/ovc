import type { BankNode, StructureLine } from './api.ts';

export interface Place {
  readonly subjectId: string | null;
  readonly examId: string | null;
  readonly sectionId: string | null;
  readonly topicId: string | null;
  readonly part: number | null;
  readonly line: number | null;
}

export const emptyPlace: Place = {
  subjectId: null,
  examId: null,
  sectionId: null,
  topicId: null,
  part: null,
  line: null,
};

export type PlaceField = keyof Place;

export type SectionScope = 'any' | 'matching';

function offered(nodes: readonly BankNode[], kind: BankNode['kind'], parentId: string | null): readonly BankNode[] {
  return nodes.filter((node) => node.kind === kind && !node.retired && node.parent_id === parentId);
}

export function sourcePlace(nodes: readonly BankNode[], topicId: string | null, fallback: Place): Place {
  if (topicId === null) return fallback;
  const topic = nodes.find((node) => node.id === topicId && node.kind === 'topic' && !node.retired);
  if (topic === undefined) return fallback;
  const section = nodes.find((node) => node.id === topic.parent_id && node.kind === 'section' && !node.retired);
  if (section === undefined || !subjectChoices(nodes).some((node) => node.id === section.parent_id)) return fallback;
  const place = {
    ...emptyPlace,
    subjectId: section.parent_id,
    sectionId: section.id,
    topicId,
    examId: section.exam_id,
  };
  if (place.examId !== null && !examChoices(nodes, place).some((node) => node.id === place.examId)) return fallback;
  return place;
}

export function subjectChoices(nodes: readonly BankNode[]): readonly BankNode[] {
  return offered(nodes, 'subject', null);
}

export function examChoices(nodes: readonly BankNode[], place: Place): readonly BankNode[] {
  return place.subjectId === null ? [] : offered(nodes, 'exam', null);
}

export function sectionChoices(nodes: readonly BankNode[], place: Place, scope: SectionScope): readonly BankNode[] {
  if (place.subjectId === null) {
    return [];
  }
  return offered(nodes, 'section', place.subjectId).filter(
    (node) => node.exam_id === null || node.exam_id === place.examId || (scope === 'any' && place.examId === null),
  );
}

export function topicChoices(nodes: readonly BankNode[], place: Place): readonly BankNode[] {
  return place.sectionId === null ? [] : offered(nodes, 'topic', place.sectionId);
}

export function selectedNumbers(values: readonly (number | null)[], current: number | null): number[] {
  return [...new Set([...values, current].filter((value): value is number => value !== null))].sort((a, b) => a - b);
}

export function sharedChoices(
  nodes: readonly BankNode[],
  place: Place,
): { readonly exams: readonly BankNode[]; readonly parts: readonly number[]; readonly lines: readonly number[] } {
  const filters =
    nodes.find((node) => node.kind === 'subject' && node.id === place.subjectId && !node.retired)?.shared_filters ?? [];
  const exams = new Set(filters.map((filter) => filter.exam_id));
  const selected = filters.filter((filter) => filter.exam_id === place.examId);
  return {
    exams: examChoices(nodes, place).filter((exam) => exams.has(exam.id)),
    parts: selectedNumbers(
      selected.map((filter) => filter.part),
      place.part,
    ),
    lines: selectedNumbers(
      selected.filter((filter) => place.part === null || filter.part === place.part).map((filter) => filter.line),
      place.line,
    ),
  };
}

export function partChoices(lines: readonly StructureLine[]): readonly number[] {
  return [...new Set(lines.map((line) => line.part))].sort((first, second) => first - second);
}

export function lineChoices(lines: readonly StructureLine[], part: number | null): readonly number[] {
  return [...new Set(lines.filter((line) => part === null || line.part === part).map((line) => line.line))].sort(
    (first, second) => first - second,
  );
}

export function choose(place: Place, field: PlaceField, value: string | null): Place {
  switch (field) {
    case 'subjectId':
      return { ...emptyPlace, subjectId: value };
    case 'examId':
      return { ...place, examId: value, sectionId: null, topicId: null, part: null, line: null };
    case 'sectionId':
      return { ...place, sectionId: value, topicId: null };
    case 'topicId':
      return { ...place, topicId: value };
    case 'part':
      return { ...place, part: numberOf(value), line: null };
    case 'line':
      return { ...place, line: numberOf(value) };
  }
}

function numberOf(value: string | null): number | null {
  if (value === null || !/^[0-9]{1,2}$/.test(value)) {
    return null;
  }
  return Number(value);
}

export function nodeName(nodes: readonly BankNode[], id: string | null): string | null {
  return id === null ? null : (nodes.find((node) => node.id === id)?.name ?? null);
}

export function placeNames(nodes: readonly BankNode[], place: Place): readonly string[] {
  return [place.subjectId, place.examId, place.sectionId, place.topicId]
    .map((id) => nodeName(nodes, id))
    .filter((name) => name !== null);
}
