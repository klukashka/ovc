import { type ReactElement, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMediaQuery, useThemeChoice, wideLayoutQuery } from '../../app/context.ts';
import { useTranslation } from 'react-i18next';
import { Link, useOutletContext } from 'react-router';
import { EmblemSlot } from '../../components/frame/EmblemSlot.tsx';
import type { WelcomeHeaderSlots } from '../../components/frame/PublicFrame.tsx';
import { ActionMenu } from '../../components/ui/ActionMenu.tsx';
import { CloseButton } from '../../components/ui/CloseButton.tsx';
import { ModalDialog } from '../../components/ui/Dialog.tsx';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { Page } from '../../components/ui/Page.tsx';
import { MoonIcon, SunIcon, SystemIcon } from '../../components/ui/icons.tsx';
import { asApiError } from '../../lib/api/client.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { welcomeTextLoaders } from './welcomeTexts.ts';
import { LessonTour, type Stage, type Subject } from './LessonTour.tsx';
import { TourIcon } from './TourIcon.tsx';
import './welcome.css';

function Signup(): ReactElement {
  const { t } = useTranslation();
  return (
    <Link to="/signup" className="btn bg-accent">
      {t('welcome.primary')}
      <TourIcon name="right" />
    </Link>
  );
}

function Dashboard({
  subject,
  onReview,
  onChat,
}: {
  readonly subject: Subject;
  readonly onReview: () => void;
  readonly onChat: (button: HTMLButtonElement) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="scene">
      <svg className="curves" viewBox="0 0 550 460" preserveAspectRatio="none" aria-hidden="true">
        <g fill="none" stroke="currentColor" strokeOpacity=".25">
          {Array.from({ length: 20 }, (_, index) => (
            <g key={index}>
              <ellipse cx="22" cy="440" rx={25 + index * 18} ry={48 + index * 15} transform="rotate(-30 22 440)" />
              <ellipse cx="525" cy="-45" rx={54 + index * 17} ry={65 + index * 13} transform="rotate(28 525 -45)" />
            </g>
          ))}
        </g>
      </svg>
      <div className="dash">
        <div className="bar">
          <h2>{t('welcome.today')}</h2>
          <small>{t('welcome.date')}</small>
        </div>
        <div className="week">
          {(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const).map((day, i) => (
            <div key={day} className={day === 'wed' ? 'on' : ''}>
              {t(`welcome.${day}`)}
              <b>{14 + i}</b>
            </div>
          ))}
        </div>
        <div className="lesson">
          <div className="avatar">{t('welcome.initials')}</div>
          <div>
            <small>{t('welcome.meeting')}</small>
            <strong>{t(subject === 'math' ? 'welcome.mathTitle' : 'welcome.englishTitle')}</strong>
          </div>
          <TourIcon name="camera" />
        </div>
        <div className="smallcap">{t('welcome.attention')}</div>
        <button type="button" className="linebtn" onClick={onReview}>
          <TourIcon name="check" />
          {t('welcome.waiting')}
          <TourIcon name="chev" />
        </button>
        <button
          type="button"
          className="linebtn"
          onClick={(event) => {
            onChat(event.currentTarget);
          }}
        >
          <TourIcon name="chat" />
          {t('welcome.unread')}
          <TourIcon name="chev" />
        </button>
      </div>
      <span className="caption">{t('welcome.caption')}</span>
    </div>
  );
}

function Details(): ReactElement {
  const { t } = useTranslation();
  const features = [
    ['bank', 'books'],
    ['builder', 'edit'],
    ['auto', 'check'],
    ['schedule', 'calendar'],
    ['chat', 'chat'],
    ['payment', 'wallet'],
  ] as const;
  return (
    <>
      <section id="tools" className="wrap pad">
        <h2>{t('welcome.features')}</h2>
        <div className="cols">
          {features.map(([key, icon]) => (
            <article key={key}>
              <TourIcon name={icon} />
              <h3>{t(`welcome.${key}`)}</h3>
              <p>{t(`welcome.${key}Body`)}</p>
            </article>
          ))}
        </div>
      </section>
      <div className="band">
        <section id="start" className="wrap pad">
          <h2>{t('welcome.steps')}</h2>
          <ol className="cols">
            {(['1', '2', '3'] as const).map((key) => (
              <li key={key}>
                <span className="number">{key}</span>
                <h3>{t(`welcome.step${key}`)}</h3>
                <p>{t(`welcome.stepBody${key}`)}</p>
              </li>
            ))}
          </ol>
          <div className="actions">
            <Signup />
          </div>
        </section>
      </div>
      <section id="faq" className="wrap pad faq">
        <h2>{t('welcome.questions')}</h2>
        <div>
          {(['1', '2', '3', '4', '5', '6', '7'] as const).map((key) => (
            <details key={key} open={key === '1'}>
              <summary>{t(`welcome.question${key}`)}</summary>
              <p>{t(`welcome.answer${key}`)}</p>
            </details>
          ))}
        </div>
      </section>
      <div className="rule"></div>
      <footer>
        <nav className="wrap foot" aria-label={t('welcome.documents')}>
          <a className="brand" href="#top">
            <EmblemSlot unread={null} />
          </a>
          {(['privacy', 'consent', 'terms'] as const).map((key) => (
            <Link key={key} to={`/${key}`}>
              {t(`page.${key}`)}
            </Link>
          ))}
        </nav>
      </footer>
    </>
  );
}

function returnFocusBeforeNavRemoval(nav: HTMLElement | null): (() => void) | undefined {
  if (nav === null) return undefined;
  return () => {
    if (nav.contains(document.activeElement)) {
      nav.closest('header')?.querySelector<HTMLAnchorElement>('a[href="/"]')?.focus();
    }
  };
}

function SectionLinks(): ReactElement | null {
  const { t } = useTranslation();
  const target = useOutletContext<WelcomeHeaderSlots | null>()?.links ?? null;
  const wide = useMediaQuery(wideLayoutQuery);
  if (!wide || target === null) return null;
  return createPortal(
    <nav ref={returnFocusBeforeNavRemoval} className="welcome-links" aria-label={t('welcome.nav.label')}>
      {(['example', 'tools', 'start', 'faq'] as const).map((key) => (
        <a key={key} href={'#' + key}>
          {t(`welcome.nav.${key}`)}
        </a>
      ))}
    </nav>,
    target,
  );
}

const themeIcons = { system: SystemIcon, light: SunIcon, dark: MoonIcon };

function WelcomeThemeMenu(): ReactElement | null {
  const { t } = useTranslation();
  const target = useOutletContext<WelcomeHeaderSlots | null>()?.theme ?? null;
  const [chosen, choose] = useThemeChoice();
  const Icon = themeIcons[chosen];
  if (target === null) return null;
  return createPortal(
    <div role="group" aria-label={t('theme.label')} className="flex rounded-full bg-hover p-0.5">
      <ActionMenu
        align="fit"
        unavailable={false}
        label={`${t('theme.label')} · ${t(`theme.${chosen}`)}`}
        items={(['system', 'light', 'dark'] as const).map((theme) => ({
          label: t(`theme.${theme}`),
          onChoose: (): void => {
            choose(theme);
          },
        }))}
      >
        <Icon />
      </ActionMenu>
    </div>,
    target,
  );
}

function WelcomeContent(): ReactElement {
  const { t } = useTranslation();
  const [subject, setSubject] = useState<Subject>('math');
  const [stage, setStage] = useState<Stage>('lesson');
  const [panel, setPanel] = useState<'join' | 'chat' | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const example = useRef<HTMLElement>(null);

  useEffect(() => {
    const dialog = title.current?.closest('dialog');
    if (panel !== null && dialog?.open) {
      if (dialog.scrollHeight > dialog.clientHeight) {
        dialog.scrollTop = 0;
      } else {
        close.current?.focus();
      }
    }
  }, [panel]);

  return (
    <div className="welcome">
      <SectionLinks />
      <section className="wrap hero">
        <div className="intro">
          <div className="kicker">{t('welcome.kicker')}</div>
          <div aria-hidden="true" className="headline">
            {t('welcome.first')}
            <br />
            {t('welcome.second')} <span>{t('welcome.third')}</span>
          </div>
          <p>{t('welcome.intro')}</p>
          <div className="actions">
            <Signup />
            <Link className="link" to="/signup/student">
              {t('welcome.studentEntry')}
              <TourIcon name="right" />
            </Link>
            <a
              href="#example"
              className="link"
              onClick={() => {
                setStage('lesson');
              }}
            >
              <span className="full">{t('welcome.explore')}</span>
              <span className="short">{t('welcome.sample')}</span>
              <TourIcon name="down" />
            </a>
          </div>
          <button
            type="button"
            className="helper"
            onClick={(event) => {
              opener.current = event.currentTarget;
              setPanel('join');
            }}
          >
            {t('welcome.join')}
            <TourIcon name="chev" />
          </button>
        </div>
        <Dashboard
          subject={subject}
          onReview={() => {
            setStage('review');
            example.current?.focus();
            example.current?.scrollIntoView();
          }}
          onChat={(button) => {
            opener.current = button;
            setPanel('chat');
          }}
        />
      </section>
      <div className="band">
        <section ref={example} id="example" tabIndex={-1} className="wrap pad">
          <LessonTour subject={subject} stage={stage} setStage={setStage} setSubject={setSubject} />
        </section>
      </div>
      <Details />
      <ModalDialog
        open={panel !== null}
        busy={false}
        labelledBy="welcome-panel"
        returnFocus={opener}
        initialFocus={title}
        onClose={() => {
          setPanel(null);
        }}
      >
        <div className="bar">
          <h2 ref={title} tabIndex={-1} id="welcome-panel">
            {t(panel === 'chat' ? 'welcome.chatTitle' : 'welcome.joinTitle')}
          </h2>
          <CloseButton
            label={t('welcome.close')}
            onClick={() => {
              setPanel(null);
            }}
          />
        </div>
        {panel === 'chat' ? (
          (['1', '2', '3'] as const).map((key) => (
            <p className="dialogue" key={key}>
              <b>{t(`welcome.from${key}`)}</b>
              {t(`welcome.message${key}`)}
            </p>
          ))
        ) : (
          <div className="join-instructions">
            {t('welcome.joinBody')
              .split('\n\n')
              .map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
          </div>
        )}
        <button
          type="button"
          ref={close}
          className="btn"
          onClick={() => {
            setPanel(null);
          }}
        >
          {t('welcome.dismiss')}
        </button>
      </ModalDialog>
    </div>
  );
}

export function WelcomePage(): ReactElement {
  const texts = useFeatureTexts('welcome', welcomeTextLoaders);
  return (
    <Page title="page.welcome" titleSize="display">
      <WelcomeThemeMenu />
      {texts.ready ? (
        <WelcomeContent />
      ) : texts.failed ? (
        <LoadFailed error={asApiError(undefined)} onRetry={texts.retry} />
      ) : (
        <DelayedLoading />
      )}
    </Page>
  );
}
