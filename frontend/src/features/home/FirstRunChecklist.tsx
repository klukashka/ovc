import { useQueryClient } from '@tanstack/react-query';
import { type ReactElement, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { type ActionState, done, refusedBy, useAction } from '../../components/ui/action.ts';
import type { ConfirmationReason } from '../../components/ui/ConfirmationPrompt.tsx';
import { CloseButton } from '../../components/ui/CloseButton.tsx';
import { CheckIcon, ChevronRightIcon } from '../../components/ui/icons.tsx';
import { pageHeading, useFocusAfterRemovedControl, useFocusAfterRemovedRow } from '../../components/ui/liveRows.ts';
import { Refusal } from '../../components/ui/Refusal.tsx';
import { useApiClient } from '../../lib/api/client.ts';
import type { Me } from '../../lib/api/session.ts';
import { CopyTutorCode } from './InviteCard.tsx';
import { tutorSettingsKey } from '../settings/tutorSettings.ts';
import { type TutorHome, type TutorHomeChecklist, homeKey, tutorHomeKey } from './api.ts';

type StepName = 'profile' | 'invite' | 'schedule' | 'assignment';

const stepText = {
  profile: 'firstRun.checklistProfile',
  invite: 'firstRun.checklistInvite',
  schedule: 'firstRun.checklistSchedule',
  assignment: 'firstRun.checklistAssignment',
} as const satisfies Readonly<Record<StepName, string>>;

const stepAction = {
  profile: 'firstRun.checklistProfileAction',
  invite: 'firstRun.checklistInviteAction',
  schedule: 'firstRun.checklistScheduleAction',
  assignment: 'firstRun.checklistAssignmentAction',
} as const satisfies Readonly<Record<StepName, string>>;

const hints = {
  profile: 'firstRun.profileHint',
  invite: 'firstRun.inviteHint',
  schedule: 'firstRun.scheduleHint',
  assignment: 'firstRun.assignmentHint',
} as const;

interface Step {
  readonly name: StepName;
  readonly done: boolean;
  readonly address: string;
  readonly confirmation: ConfirmationReason | null;
}

function stepsOf(checklist: TutorHomeChecklist, confirmed: boolean): readonly Step[] {
  const { steps } = checklist;
  return [
    { name: 'profile', done: steps.profile, address: '/settings/profile#details', confirmation: null },
    {
      name: 'invite',
      done: steps.student === true,
      address: '/students',
      confirmation: steps.student === null ? 'invite' : null,
    },
    {
      name: 'schedule',
      done: steps.lesson,
      address: '/schedule',
      confirmation: confirmed ? null : 'schedule',
    },
    { name: 'assignment', done: steps.assignment, address: '/homework/library', confirmation: null },
  ];
}

export function checklistShown(checklist: TutorHomeChecklist): boolean {
  const { steps } = checklist;
  return (
    !checklist.onboarding_dismissed && !(steps.profile && steps.student === true && steps.lesson && steps.assignment)
  );
}

function withDismissal(home: TutorHome | undefined): TutorHome | undefined {
  return home === undefined ? undefined : { ...home, checklist: { ...home.checklist, onboarding_dismissed: true } };
}

function followChecklist(node: HTMLElement | null): (() => void) | undefined {
  if (node === null) return undefined;
  return () => {
    if (node.contains(document.activeElement)) {
      queueMicrotask(() => {
        if (document.activeElement === document.body) pageHeading()?.focus();
      });
    }
  };
}

function ShowTips({ onShow }: { readonly onShow: () => void }): ReactElement {
  const { t } = useTranslation();
  const button = useFocusAfterRemovedControl<HTMLButtonElement>(pageHeading);
  return (
    <button
      ref={button}
      type="button"
      className="min-h-11 self-start rounded-action px-3 text-small text-accent-text hover:bg-hover"
      onClick={onShow}
    >
      {t('firstRun.checklistRestore')}
    </button>
  );
}

export function FirstRunChecklist({
  me,
  checklist,
  code,
  onDismissed,
}: {
  readonly me: Me;
  readonly checklist: TutorHomeChecklist;
  readonly code: TutorHome['tutor_code'];
  readonly onDismissed: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const headingId = useId();
  const listRef = useRef<HTMLOListElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const action = useAction((settled) => {
    if (settled.kind === 'done') {
      onDismissed();
    }
  });
  const steps = stepsOf(checklist, me.state === 'active');
  const completed = steps.filter((step) => step.done).length;
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    if (preview) headingRef.current?.focus();
  }, [preview]);
  const shown = checklistShown(checklist) || (preview && completed < steps.length);
  useFocusAfterRemovedRow(
    listRef,
    shown ? steps.map((step) => `${step.name}-${String(step.done)}`) : [],
    'a',
    headingRef,
  );

  function dismiss(): void {
    if (checklist.onboarding_dismissed) {
      setPreview(false);
      onDismissed();
      return;
    }
    action.run(async (): Promise<ActionState> => {
      const { data, error, response } = await client.PATCH('/api/v1/tutor/settings', {
        body: { onboarding_dismissed: true },
      });
      if (data === undefined) {
        return refusedBy(response, error);
      }
      await queryClient.cancelQueries({ queryKey: tutorHomeKey });
      queryClient.setQueryData<TutorHome>(tutorHomeKey, withDismissal);
      queryClient.setQueryData(tutorSettingsKey, data);
      void queryClient.invalidateQueries({ queryKey: homeKey });
      return done;
    });
  }

  if (!shown) {
    return completed === steps.length ? null : (
      <ShowTips
        onShow={() => {
          setPreview(true);
        }}
      />
    );
  }
  return (
    <section
      ref={followChecklist}
      aria-labelledby={headingId}
      className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 ref={headingRef} id={headingId} tabIndex={-1} className="text-heading outline-none">
          {t('firstRun.checklistHeading')}
        </h2>
        <span className="me-auto text-small text-text-muted">
          {t('firstRun.progress', { count: completed, total: steps.length })}
        </span>
        <CloseButton label={t('firstRun.checklistDismiss')} busy={action.busy} onClick={dismiss} />
      </div>
      <Refusal state={action.state} />
      <div aria-hidden="true" className="flex gap-1">
        {steps.map((step) => (
          <span
            key={step.name}
            className={step.done ? 'h-1 flex-1 rounded-full bg-accent' : 'h-1 flex-1 rounded-full bg-border'}
          />
        ))}
      </div>
      <ol ref={listRef} className="divide-y divide-border">
        {steps.map((step, index) => {
          const content = (
            <>
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-small font-semibold text-accent-text"
              >
                {step.done ? <CheckIcon /> : index + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className={step.done ? 'text-text-muted line-through' : 'text-strong'}>
                  {t(stepText[step.name])}
                  <span className="sr-only">
                    {' '}
                    {step.done ? t('firstRun.checklistDone') : t('firstRun.checklistNotDone')}
                  </span>
                </span>
                {step.done ? null : step.confirmation === null ? (
                  <span className="text-small text-text-muted">{t(hints[step.name])}</span>
                ) : (
                  <span className="text-small text-text-muted">{t(`confirmationPrompt.${step.confirmation}`)}</span>
                )}
              </div>
            </>
          );
          const row = '-mx-3 flex min-h-11 items-center gap-3 rounded-md px-3 py-4';
          const key = step.name + '-' + String(step.done);
          return (
            <li key={key} data-row={key} data-step={step.name} data-done={step.done}>
              {step.done || step.confirmation !== null ? (
                <div className={row}>{content}</div>
              ) : (
                <Link
                  to={step.address}
                  aria-label={t(stepText[step.name]) + ' · ' + t(stepAction[step.name])}
                  className={row + ' transition-colors hover:bg-hover focus-visible:bg-hover'}
                >
                  {content}
                  <ChevronRightIcon />
                </Link>
              )}
              {step.name === 'invite' &&
              !step.done &&
              step.confirmation === null &&
              code.active &&
              me.state === 'active' ? (
                <div className="pb-3 ps-11">
                  <CopyTutorCode code={code} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
