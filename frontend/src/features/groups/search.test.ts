import { describe, expect, test } from 'vitest';

import { groupNameMatches } from './search.ts';

describe('group name search', () => {
  test.each([
    {
      title: 'a group name matches a search that differs only in case, including Cyrillic',
      name: 'Английский B2',
      search: 'АНГЛИЙСКИЙ b2',
      expected: true,
    },
    {
      title: 'a group name matches a search surrounded by spaces',
      name: 'Evening group',
      search: '  evening  ',
      expected: true,
    },
    { title: 'a group name matches a search inside it', name: 'Утренняя группа', search: 'нняя гру', expected: true },
    { title: 'a blank search matches every group', name: 'Evening group', search: '   ', expected: true },
    {
      title: 'a group name does not match a search it does not contain',
      name: 'Ёлка',
      search: 'елка',
      expected: false,
    },
  ])('$title', ({ name, search, expected }) => {
    const matched = groupNameMatches(name, search);

    expect(matched).toBe(expected);
  });
});
