import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TourIcon } from './TourIcon.tsx';

export type Subject = 'math' | 'english';
const stages = {
  lesson: { icon: 'camera', title: 'room', next: 'assignment', button: 'nextAssignment' },
  assignment: { icon: 'calendar', title: 'homework', next: 'review', button: 'nextReview' },
  review: { icon: 'check', title: 'checking', next: 'student', button: 'nextStudent' },
  student: { icon: 'chat', title: 'account', next: 'lesson', button: 'nextLesson' },
} as const;
export type Stage = keyof typeof stages;
const order = ['lesson', 'assignment', 'review', 'student'] as const;

function Board({ subject }: { readonly subject: Subject }): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="board">
      {subject === 'english' ? (
        <div className="english" lang="en">
          {t('welcome.sentence')} <del>go</del> <strong>went</strong> {t('welcome.beach')}
          <br />
          <br />
          <strong>go → went</strong> · see → saw
        </div>
      ) : (
        <svg className="chart" viewBox="0 0 450 202" role="img" aria-label={t('welcome.graph')}>
          <path
            d="M46 120H422m-7-5 7 5-7 5M95 181V15m-5 7 5-7 5 7"
            fill="none"
            stroke="var(--color-icon)"
            strokeWidth="1.5"
          />
          <path
            d="M109 21 Q225 300 341 21"
            stroke="var(--color-accent)"
            fill="none"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <g fill="var(--color-accent)">
            <circle cx="162.5" cy="120" r="5" />
            <circle cx="287.5" cy="120" r="5" />
          </g>
          <g fontSize="15" fill="var(--color-text-muted)">
            <text x="80" y="138">
              0
            </text>
            <text x="153" y="142">
              1
            </text>
            <text x="289" y="142">
              3
            </text>
            <text x="417" y="141">
              x
            </text>
            <text x="73" y="25">
              y
            </text>
          </g>
          <text x="225" y="61" textAnchor="middle" fontSize="20" fill="currentColor">
            x² − 4x + 3 = 0
          </text>
          <text x="225" y="89" textAnchor="middle" fontSize="15" fill="var(--color-accent-text)">
            (x − 1)(x − 3) = 0
          </text>
        </svg>
      )}
    </div>
  );
}

interface Selection {
  readonly subject: Subject;
  readonly stage: Stage;
}

function Example({ subject, stage }: Selection): ReactElement {
  const { t } = useTranslation();
  const math = subject === 'math';
  const theme = t(math ? 'welcome.roots' : 'welcome.past');
  const mistake = math ? '(x + 1)(x − 3)' : t('welcome.mistake');
  if (stage === 'lesson')
    return (
      <>
        <h3>{t(math ? 'welcome.mathTitle' : 'welcome.englishTitle')}</h3>
        <Board subject={subject} />
        <div className="call">
          <TourIcon name="mic" />
          <TourIcon name="camera" />
          {t('welcome.shared')}
        </div>
      </>
    );
  if (stage === 'assignment')
    return (
      <>
        <h3>{theme}</h3>
        <div className="task">
          <small>{t('welcome.choice')}</small>
          <p>{t(math ? 'welcome.mathQuestion' : 'welcome.englishQuestion')}</p>
        </div>
        <div className="task">
          <small>{t('welcome.written')}</small>
          <p>{t(math ? 'welcome.mathPrompt' : 'welcome.englishPrompt')}</p>
        </div>
        <div className="note">{t('welcome.deadline')}</div>
      </>
    );
  const review = stage === 'review';
  return (
    <>
      <h3>{review ? t('welcome.submission') : theme}</h3>
      {review ? (
        <div className="task">
          <b>01 · {math ? t('welcome.mathAnswer') : 'went'}</b>
          <div className="state">
            <TourIcon name="check" />
            {t('welcome.correct')}
          </div>
        </div>
      ) : null}
      <div className="task">
        <small>{t(review ? 'welcome.freeText' : 'welcome.revision')}</small>
        <p>{mistake}</p>
      </div>
      <div className="note">
        <small>{t('welcome.feedback')}</small>
        {t(math ? 'welcome.mathHint' : 'welcome.englishHint')}
      </div>
      {review ? null : (
        <div className="task">
          <small>{t('welcome.improved')}</small>
          <p>
            <b>{math ? '(x − 1)(x − 3)' : t('welcome.correction')}</b>
          </p>
        </div>
      )}
    </>
  );
}

export function LessonTour({
  stage,
  subject,
  setStage,
  setSubject,
}: Selection & {
  readonly setStage: (value: Stage) => void;
  readonly setSubject: (value: Subject) => void;
}): ReactElement {
  const { t } = useTranslation();
  const current = stages[stage];
  return (
    <>
      <div className="title bar">
        <div>
          <h2>{t('welcome.example')}</h2>
          <p>{t('welcome.description')}</p>
        </div>
        <div className="topic" role="group" aria-label={t('welcome.subject')}>
          {(['math', 'english'] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={subject === key}
              onClick={() => {
                setSubject(key);
              }}
            >
              {t(`welcome.${key}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="tour">
        <div className="tabs" role="group" aria-label={t('welcome.stages')}>
          {order.map((key, index) => (
            <button
              type="button"
              key={key}
              className="tab"
              aria-pressed={key === stage}
              onClick={() => {
                setStage(key);
              }}
            >
              <em>0{index + 1}</em>
              <span>
                <b>{t(`welcome.${key}`)}</b>
                <small>{t(`welcome.${key}Body`)}</small>
              </span>
            </button>
          ))}
        </div>
        <div className="tourstage">
          <div className="demo" aria-live="polite" aria-atomic="true">
            <div className="demotop row">
              <TourIcon name={current.icon} />
              {t(`welcome.${current.title}`)}
              <small>{t('welcome.sample')}</small>
            </div>
            <div className="inner">
              <Example stage={stage} subject={subject} />
            </div>
          </div>
          <div className="bar">
            <span className="counter">{t('welcome.total', { step: order.indexOf(stage) + 1 })}</span>
            <button
              type="button"
              className="next"
              onClick={() => {
                setStage(current.next);
              }}
            >
              {t(`welcome.${current.button}`)}
              <TourIcon name="right" />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
