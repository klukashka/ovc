import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, test } from 'vitest';

import { createI18n } from '../../lib/i18n/i18n.ts';
import { homeworkTexts } from '../homework/texts.en.ts';
import type { QuestionType, ReviewAnswer, ReviewOption, ReviewQuestion } from './api.ts';
import { QuestionAnswer } from './ReviewAnswer.tsx';

afterEach(() => {
  cleanup();
});

function choiceQuestion(type: QuestionType, options: readonly ReviewOption[]): ReviewQuestion {
  return {
    id: '5d1f0c2a-7b3e-4c8d-9e1f-2a3b4c5d6e7f',
    type,
    prompt: 'Pick the answers.',
    points: 2,
    options,
    acceptedAnswers: [],
    value: '',
    tolerance: '',
    images: [],
  };
}

function chosen(optionIds: readonly string[]): ReviewAnswer {
  return { optionIds, text: '', normalised: null, autoPoints: null, autoCorrect: null, files: [] };
}

const options: readonly ReviewOption[] = [
  { id: 'chosen-correct', text: '−3', correct: true },
  { id: 'chosen-wrong', text: '4', correct: false },
  { id: 'missed', text: '−12', correct: true },
  { id: 'plain', text: '0', correct: false },
];

async function renderChoice(type: QuestionType): Promise<void> {
  const i18n = await createI18n('en');
  i18n.addResourceBundle('en', 'translation', { homework: homeworkTexts }, true, true);
  render(
    <I18nextProvider i18n={i18n}>
      <QuestionAnswer
        headingId="question-1"
        number={1}
        question={choiceQuestion(type, options)}
        answer={chosen(['chosen-correct', 'chosen-wrong'])}
        onFailed={() => undefined}
      />
    </I18nextProvider>,
  );
}

function optionReadings(): string[] {
  return screen.getAllByRole('listitem').map((item) => item.textContent);
}

function markStates(): (string | null)[] {
  return screen
    .getAllByRole('listitem')
    .map((item) => item.querySelector('svg')?.getAttribute('data-choice-mark') ?? null);
}

describe('choice options on the review screen', () => {
  test('each option reads its text followed only by the words that apply to it', async () => {
    await renderChoice('multiple_choice');

    const readings = optionReadings();

    expect(readings).toEqual(['−3, Chosen, Correct', '4, Chosen, Incorrect', '−12, Correct', '0']);
  });

  test('each option carries the mark of its state', async () => {
    await renderChoice('multiple_choice');

    const states = markStates();

    expect(states).toEqual(['chosenCorrect', 'chosenWrong', 'missed', 'plain']);
  });

  test.each([
    ['single_choice', 'circle'],
    ['multiple_choice', 'rect'],
  ] as const)('a %s question draws its marks as a %s', async (type, shape) => {
    await renderChoice(type);

    const shapes = screen.getAllByRole('listitem').map((item) => item.querySelector('svg')?.firstElementChild?.tagName);

    expect(shapes).toEqual([shape, shape, shape, shape]);
  });

  test('no option shows a visible status word', async () => {
    await renderChoice('single_choice');

    const visibleWords = screen
      .getAllByRole('listitem')
      .flatMap((item) => [...item.querySelectorAll('span:not(.sr-only)')])
      .map((span) => span.textContent)
      .filter((text) => text !== '');

    expect(visibleWords).toEqual(['−3', '4', '−12', '0']);
  });
});
