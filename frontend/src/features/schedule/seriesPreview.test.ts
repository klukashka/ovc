import { expect, test } from 'vitest';
import { previewBody } from './seriesPreview.ts';

const rule = {
  date: '2030-03-27',
  start: '12:00',
  weekdays: [1, 3],
  interval: 2,
  openEnded: false,
  endDate: '2030-04-10',
};

test('preview sends timing only and never includes audience or materials', () => {
  const draft = { ...rule, relationship_id: 'card', title: 'Lesson', material_ids: ['id'] };

  const body = previewBody(draft);

  expect(body).toEqual({
    date: rule.date,
    start: rule.start,
    weekdays: [1, 3],
    interval_weeks: 2,
    end_date: rule.endDate,
  });
});

test('an open series omits a previously entered end date', () => {
  const draft = { ...rule, openEnded: true };

  const body = previewBody(draft);

  expect(body).toEqual({ date: rule.date, start: rule.start, weekdays: [1, 3], interval_weeks: 2, open_ended: true });
});

test('invalid intervals never start a preview', () => {
  const drafts = [0, 53, 1.5].map((interval) => ({ ...rule, interval }));

  const bodies = drafts.map(previewBody);

  expect(bodies).toEqual([null, null, null]);
});
