import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { linkClass } from '../../components/ui/Form.tsx';
import { downloadAddress } from '../../lib/files/downloadAddress.ts';
import { TaskResources } from '../../lib/files/TaskResources.tsx';
import { Markdown } from '../../lib/markdown/Markdown.tsx';
import { StructuredAnswer } from '../assignment/StructuredAnswer.tsx';
import { formatStorage } from '../settings/storageAmount.ts';
import type { ReviewAnswer, ReviewFile, ReviewQuestion } from './api.ts';

export function fileAddress(file: ReviewFile): string | null {
  return file.url === '' ? null : downloadAddress(file.attachmentId, file.url, window.location.origin);
}

function isPicture(file: ReviewFile): boolean {
  return file.mediaType.startsWith('image/') && file.width !== null && file.height !== null;
}

export function FileLink({ file }: { readonly file: ReviewFile }): ReactElement {
  const address = fileAddress(file);
  return address === null ? (
    <span dir="auto" className="min-w-0 break-words">
      {file.filename}
    </span>
  ) : (
    <a
      href={address}
      download={file.filename}
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      dir="auto"
      className={`${linkClass} min-h-0 min-w-0 break-words`}
    >
      {file.filename}
    </a>
  );
}

function Picture({
  file,
  onFailed,
}: {
  readonly file: ReviewFile;
  readonly onFailed: (address: string) => void;
}): ReactElement | null {
  const address = fileAddress(file);
  if (address === null || !isPicture(file)) {
    return null;
  }
  return (
    <img
      src={address}
      alt=""
      width={file.width ?? undefined}
      height={file.height ?? undefined}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => {
        onFailed(address);
      }}
      className="h-auto max-h-96 w-auto max-w-full rounded-md border border-border"
    />
  );
}

function FileList({
  files,
  onFailed,
}: {
  readonly files: readonly ReviewFile[];
  readonly onFailed: (address: string) => void;
}): ReactElement {
  const { i18n } = useTranslation();
  return (
    <ul className="flex flex-col gap-3">
      {files.map((file) => (
        <li key={file.attachmentId} className="flex flex-col items-start gap-2">
          <span className="flex flex-wrap items-center gap-x-3">
            <FileLink file={file} />
            <span className="text-small text-text-muted">{formatStorage(file.sizeBytes, i18n.language)}</span>
          </span>
          <Picture file={file} onFailed={onFailed} />
        </li>
      ))}
    </ul>
  );
}

function correctAnswer(question: ReviewQuestion): string | null {
  switch (question.type) {
    case 'matching':
    case 'ordering':
    case 'cloze':
    case 'table':
    case 'short_text':
      return question.acceptedAnswers.join(', ');
    case 'short_number':
      return question.tolerance === '' || question.tolerance === '0'
        ? question.value
        : `${question.value} ± ${question.tolerance}`;
    default:
      return null;
  }
}

type ChoiceState = 'chosenCorrect' | 'chosenWrong' | 'missed' | 'plain';

type ChoiceShape = 'circle' | 'square';

type ChoiceWord = 'homework.review.chosen' | 'homework.review.correct' | 'homework.review.incorrect';

const choiceWords: Readonly<Record<ChoiceState, readonly ChoiceWord[]>> = {
  chosenCorrect: ['homework.review.chosen', 'homework.review.correct'],
  chosenWrong: ['homework.review.chosen', 'homework.review.incorrect'],
  missed: ['homework.review.correct'],
  plain: [],
};

const choiceTone: Readonly<Record<ChoiceState, string>> = {
  chosenCorrect: 'text-success',
  chosenWrong: 'text-danger',
  missed: 'text-success',
  plain: 'text-border-strong',
};

function choiceStateOf(chosen: boolean, correct: boolean): ChoiceState {
  if (chosen) {
    return correct ? 'chosenCorrect' : 'chosenWrong';
  }
  return correct ? 'missed' : 'plain';
}

function ChoiceOutline({ shape, filled }: { readonly shape: ChoiceShape; readonly filled: boolean }): ReactElement {
  const fill = filled ? 'currentColor' : 'none';
  return shape === 'circle' ? (
    <circle cx="8" cy="8" r="6.5" fill={fill} />
  ) : (
    <rect x="1.5" y="1.5" width="13" height="13" rx="3" fill={fill} />
  );
}

function ChoiceMark({ shape, state }: { readonly shape: ChoiceShape; readonly state: ChoiceState }): ReactElement {
  const filled = state === 'chosenCorrect' || state === 'chosenWrong';
  return (
    <svg
      width={16}
      height={16}
      data-choice-mark={state}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${choiceTone[state]}`}
    >
      <ChoiceOutline shape={shape} filled={filled} />
      {state === 'chosenWrong' ? <path d="M5.5 5.5l5 5M10.5 5.5l-5 5" className="text-bg" /> : null}
      {state === 'chosenCorrect' ? <path d="M5 8.3l2 2 4-4.6" className="text-bg" /> : null}
      {state === 'missed' ? <path d="M5 8.3l2 2 4-4.6" /> : null}
    </svg>
  );
}

function AnswerValue({
  question,
  answer,
  onFailed,
}: {
  readonly question: ReviewQuestion;
  readonly answer: ReviewAnswer | undefined;
  readonly onFailed: (address: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  switch (question.type) {
    case 'single_choice':
    case 'multiple_choice':
      return (
        <ul className="flex flex-col gap-1">
          {question.options.map((option) => {
            const state = choiceStateOf(answer?.optionIds.includes(option.id) === true, option.correct);
            const words = choiceWords[state].map((key) => t(key));
            return (
              <li key={option.id} className="flex gap-2">
                <span className="flex h-lh shrink-0 items-center">
                  <ChoiceMark shape={question.type === 'multiple_choice' ? 'square' : 'circle'} state={state} />
                </span>
                <span dir="auto" className="min-w-0 break-words">
                  {option.text}
                </span>
                {words.length === 0 ? null : <span className="sr-only">{`, ${words.join(', ')}`}</span>}
              </li>
            );
          })}
        </ul>
      );
    case 'file':
      if (answer?.text) {
        return (
          <p dir="auto" className="break-words whitespace-pre-wrap">
            {answer.text}
          </p>
        );
      }
      return answer === undefined || answer.files.length === 0 ? (
        <p className="text-text-muted">{t('homework.review.noAnswer')}</p>
      ) : (
        <FileList files={answer.files} onFailed={onFailed} />
      );
    case 'matching':
    case 'ordering':
    case 'cloze':
    case 'table': {
      const q = question.structure;
      if (q === undefined || !answer?.parts?.some((v) => v.trim() !== ''))
        return <p className="text-text-muted">{t('homework.review.noAnswer')}</p>;
      return (
        <StructuredAnswer
          kind={question.type}
          view={{
            labels: q.labels,
            columns: q.columns,
            holes: q.holes,
            ...(q.decimal_pair === true ? { decimal_pair: true } : {}),
            ...(q.digit_max === undefined ? {} : { digit_max: q.digit_max }),
            choices: question.type === 'matching' ? q.keys : [],
          }}
          value={answer.parts}
          disabled
          onChange={() => undefined}
        />
      );
    }
    case 'short_text':
    case 'short_number':
    case 'long_text':
      return answer === undefined || answer.text === '' ? (
        <p className="text-text-muted">{t('homework.review.noAnswer')}</p>
      ) : (
        <p dir="auto" className="break-words whitespace-pre-wrap">
          {answer.text}
        </p>
      );
  }
}

export function QuestionAnswer({
  headingId,
  number,
  question,
  answer,
  onFailed,
}: {
  readonly headingId: string;
  readonly number: number;
  readonly question: ReviewQuestion;
  readonly answer: ReviewAnswer | undefined;
  readonly onFailed: (address: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const correct = correctAnswer(question);
  const normalised = answer?.normalised ?? null;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h2 id={headingId} className="text-strong">
        {t('homework.review.question', { number })}
      </h2>
      <Markdown promptTables source={question.prompt} />
      {question.images.length === 0 ? null : <FileList files={question.images} onFailed={onFailed} />}
      {question.resources ? <TaskResources resources={question.resources} /> : null}
      <div className="flex flex-col gap-1">
        <span className="text-label text-text-muted">{t('homework.review.answer')}</span>
        <AnswerValue question={question} answer={answer} onFailed={onFailed} />
        {normalised === null || normalised === answer?.text ? null : (
          <p dir="auto" className="text-small break-words text-text-muted">
            {t('homework.review.normalised', { answer: normalised })}
          </p>
        )}
      </div>
      {correct === null ? null : (
        <div className="flex flex-col gap-1">
          <span className="text-label text-text-muted">{t('homework.review.correctAnswer')}</span>
          <p dir="auto" className="break-words">
            {correct}
          </p>
        </div>
      )}
    </div>
  );
}
