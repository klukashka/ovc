import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test } from 'vitest';
import { Details, Recipient } from './Presentation.tsx';

afterEach(cleanup);
test('finance labels and notes remain text and only the lesson id enters the link', () => {
  const value = '<b>x</b>';

  render(
    <MemoryRouter>
      <Recipient name={value} email={value} />
      <Details title={value} label={value} note={value} id="lesson" />
    </MemoryRouter>,
  );

  expect(document.querySelector('b')).toBeNull();
  expect(document.body.textContent?.split(value)).toHaveLength(6);
  expect(screen.getByRole('link', { name: value }).getAttribute('href')).toBe('/lessons/lesson');
});
