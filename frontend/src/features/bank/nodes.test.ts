import { describe, expect, test } from 'vitest';

import { type BankNode, type StructureLine, applyVisibleFilters, noFilters, visibleFilters } from './api.ts';
import {
  type Place,
  choose,
  emptyPlace,
  examChoices,
  lineChoices,
  partChoices,
  placeNames,
  sectionChoices,
  selectedNumbers,
  sharedChoices,
  sourcePlace,
  subjectChoices,
  topicChoices,
} from './nodes.ts';

function node(
  id: string,
  kind: BankNode['kind'],
  parentId: string | null,
  examId: string | null = null,
  retired = false,
): BankNode {
  return { id, kind, parent_id: parentId, exam_id: examId, name: `name of ${id}`, retired };
}

const tree: readonly BankNode[] = [
  node('biology', 'subject', null),
  node('history', 'subject', null),
  node('retired-subject', 'subject', null, null, true),
  node('oge', 'exam', null),
  node('ege', 'exam', null),
  node('retired-exam', 'exam', null, null, true),
  node('cells', 'section', 'biology'),
  node('oge-only', 'section', 'biology', 'oge'),
  node('ege-only', 'section', 'biology', 'ege'),
  node('wars', 'section', 'history'),
  node('organelles', 'topic', 'cells'),
  node('retired-topic', 'topic', 'cells', null, true),
];

const chosen: Place = {
  subjectId: 'biology',
  examId: 'oge',
  sectionId: 'oge-only',
  topicId: 'organelles',
  part: 1,
  line: 3,
};

function line(part: number, number: number): StructureLine {
  return { part, line: number, topics: [], count: 1, available: 1 };
}

const ids = (nodes: readonly BankNode[]): readonly string[] => nodes.map((entry) => entry.id);

describe('Save to bank defaults', () => {
  test('prefers the shared topic and only the exam required by its section', () => {
    const nodes = [...tree, node('exam-topic', 'topic', 'oge-only')];

    const ordinary = sourcePlace(nodes, 'organelles', chosen);
    const specific = sourcePlace(nodes, 'exam-topic', chosen);

    expect(ordinary).toEqual({
      ...emptyPlace,
      subjectId: 'biology',
      sectionId: 'cells',
      topicId: 'organelles',
    });
    expect(specific).toEqual({
      ...emptyPlace,
      subjectId: 'biology',
      sectionId: 'oge-only',
      topicId: 'exam-topic',
      examId: 'oge',
    });
  });

  test('keeps the previous choice for an absent or unavailable source path', () => {
    const nodes = [...tree, node('old', 'section', 'biology', 'retired-exam'), node('old-topic', 'topic', 'old')];
    const withoutSubject = nodes.filter((entry) => entry.id !== 'biology');
    const topics = [null, 'missing', 'retired-topic', 'old-topic'];

    const unavailable = topics.map((topic) => sourcePlace(nodes, topic, chosen));
    const orphan = sourcePlace(withoutSubject, 'organelles', chosen);

    for (const result of unavailable) {
      expect(result).toEqual(chosen);
    }
    expect(orphan).toEqual(chosen);
  });
});

describe('the bank taxonomy cascade', () => {
  test('offers only the subjects that are not retired', () => {
    const offered = subjectChoices(tree);

    expect(ids(offered)).toEqual(['biology', 'history']);
  });

  test('offers no exam, section or topic before their parent is chosen', () => {
    const offered = [
      examChoices(tree, emptyPlace),
      sectionChoices(tree, emptyPlace, 'any'),
      topicChoices(tree, emptyPlace),
    ];

    expect(offered).toEqual([[], [], []]);
  });

  test('offers every active exam once a subject is chosen, since exams stand above subjects', () => {
    const offered = examChoices(tree, { ...emptyPlace, subjectId: 'history' });

    expect(ids(offered)).toEqual(['oge', 'ege']);
  });

  test('a filter without an exam offers every section of the subject', () => {
    const offered = sectionChoices(tree, { ...emptyPlace, subjectId: 'biology' }, 'any');

    expect(ids(offered)).toEqual(['cells', 'oge-only', 'ege-only']);
  });

  test('a filing without an exam offers only the sections no exam scopes', () => {
    const offered = sectionChoices(tree, { ...emptyPlace, subjectId: 'biology' }, 'matching');

    expect(ids(offered)).toEqual(['cells']);
  });

  test('a chosen exam offers the unscoped sections and its own', () => {
    const offered = sectionChoices(tree, { ...emptyPlace, subjectId: 'biology', examId: 'oge' }, 'any');

    expect(ids(offered)).toEqual(['cells', 'oge-only']);
  });

  test('offers the chosen section’s topics that are not retired', () => {
    const offered = topicChoices(tree, { ...emptyPlace, subjectId: 'biology', sectionId: 'cells' });

    expect(ids(offered)).toEqual(['organelles']);
  });

  test('choosing a subject resets everything below it', () => {
    const place = choose(chosen, 'subjectId', 'history');

    expect(place).toEqual({ ...emptyPlace, subjectId: 'history' });
  });

  test('choosing an exam resets the section, the topic, the part and the line', () => {
    const place = choose(chosen, 'examId', 'ege');

    expect(place).toEqual({ ...emptyPlace, subjectId: 'biology', examId: 'ege' });
  });

  test('clearing the exam clears the part and the line', () => {
    const place = choose(chosen, 'examId', null);

    expect([place.part, place.line]).toEqual([null, null]);
  });

  test('choosing a section resets only the topic', () => {
    const place = choose(chosen, 'sectionId', 'cells');

    expect(place).toEqual({ ...chosen, sectionId: 'cells', topicId: null });
  });

  test('choosing a part resets the line', () => {
    const place = choose(chosen, 'part', '2');

    expect(place).toEqual({ ...chosen, part: 2, line: null });
  });

  test('a part or line that is not a number is no choice', () => {
    const place = choose(chosen, 'line', 'x');

    expect(place.line).toBeNull();
  });

  test('parts and lines come from the exam structure in order, lines within the chosen part', () => {
    const structure = [line(2, 7), line(1, 3), line(1, 1), line(2, 5)];

    const offered = [partChoices(structure), lineChoices(structure, null), lineChoices(structure, 2)];

    expect(offered).toEqual([
      [1, 2],
      [1, 3, 5, 7],
      [5, 7],
    ]);
  });

  test('the path names the chosen nodes in cascade order, retired ones included', () => {
    const names = placeNames(tree, { ...emptyPlace, subjectId: 'retired-subject', topicId: 'retired-topic' });

    expect(names).toEqual(['name of retired-subject', 'name of retired-topic']);
  });
});

test('shared choices follow only the selected subject, exam and part, without invented lines', () => {
  const nodes = [
    ...tree.slice(1),
    {
      ...node('biology', 'subject', null),
      shared_filters: [
        { exam_id: 'oge', part: 1, line: 12 },
        { exam_id: 'oge', part: 1, line: 2 },
        { exam_id: 'oge', part: 2, line: 2 },
        { exam_id: 'oge', part: 2, line: null },
      ],
    },
  ];
  const place = { ...emptyPlace, subjectId: 'biology', examId: 'oge' };

  const choices = sharedChoices(nodes, place);
  const partTwo = sharedChoices(nodes, { ...place, part: 2 }).lines;
  const noSubjectLines = sharedChoices(nodes, { ...place, subjectId: 'history' }).lines;
  const otherExam = sharedChoices(nodes, { ...place, examId: 'ege' }).lines;
  const retained = sharedChoices(nodes, { ...place, line: 9 }).lines;
  const ownLines = selectedNumbers([1, 2], 12);
  const ownParts = selectedNumbers([1], 2);

  expect(ids(choices.exams)).toEqual(['oge']);
  expect(choices.parts).toEqual([1, 2]);
  expect(choices.lines).toEqual([2, 12]);
  expect(partTwo).toEqual([2]);
  expect(noSubjectLines).toEqual([]);
  expect(otherExam).toEqual([]);
  expect(retained).toEqual([2, 9, 12]);
  expect(ownLines).toEqual([1, 2, 12]);
  expect(ownParts).toEqual([1, 2]);
});

test('own searches and resets retain the shared draft and applied collection independently', () => {
  const applied = { ...noFilters, collection: 'fipi', first: 'ovc' } as const;
  const draft = { ...noFilters, query: 'word', collection: 'ovc', first: 'fipi' } as const;

  const shown = applyVisibleFilters('own', draft, applied);
  const resetApplied = applyVisibleFilters('own', noFilters, shown);
  const resetDraft = applyVisibleFilters('own', noFilters, draft);

  expect(visibleFilters('own', shown)).toEqual({ ...noFilters, query: 'word' });
  expect(visibleFilters('shared', resetApplied)).toEqual(applied);
  expect(resetDraft).toEqual({ ...draft, query: '' });
});
