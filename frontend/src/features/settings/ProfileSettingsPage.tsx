import { useEffect, type ChangeEvent, type ReactElement, type SyntheticEvent, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ActionMenu } from '../../components/ui/ActionMenu.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import {
  ActionButton,
  FormAlert,
  FormNotice,
  FormActions,
  SubmitButton,
  TextField,
  errorMessage,
  dangerFilledButtonClass,
  fieldClass,
  fieldMessage,
  quietButtonClass,
  retryAfterSeconds,
  stringField,
} from '../../components/ui/Form.tsx';
import { MoreIcon } from '../../components/ui/icons.tsx';
import { FocusedNotice, LiveNotice } from '../../components/ui/LiveNotice.tsx';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { Page } from '../../components/ui/Page.tsx';
import { useStoredValue, valueAccess } from '../../components/ui/serverValue.ts';
import { type ApiError, apiErrorFrom, asApiError, useApiClient } from '../../lib/api/client.ts';
import { type components } from '../../lib/api/schema.ts';
import { type Me, useSession, useSignedInAccount } from '../../lib/api/session.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { SettingsDialog, SettingsLayout } from './SettingsLayout.tsx';
import { SettingsSection } from './SettingsRow.tsx';
import { settingsTextLoaders } from './settingsTexts.ts';

type Saving =
  | { readonly kind: 'idle' }
  | { readonly kind: 'saving' }
  | { readonly kind: 'saved' }
  | { readonly kind: 'refused'; readonly error: ApiError; readonly retryAfter: number | null };

type ProfilePatch = components['schemas']['ProfilePatch'];

interface PendingWork {
  readonly busy: boolean;
  readonly track: <Result>(work: Promise<Result>) => Promise<Result>;
}

const acceptedAvatarFiles = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';
const maxAvatarBytes = 5 * 1000 * 1000;
const maxSubjects = 10;

function subjectsOf(value: string): string[] {
  return value
    .split(',')
    .map((subject) => subject.trim())
    .filter((subject) => subject !== '');
}

function usePendingWork(): PendingWork {
  const [pending, setPending] = useState(0);
  return {
    busy: pending > 0,
    track: async <Result,>(work: Promise<Result>): Promise<Result> => {
      setPending((count) => count + 1);
      try {
        return await work;
      } finally {
        setPending((count) => count - 1);
      }
    },
  };
}

function useProfileUpdate(work: PendingWork): {
  readonly saving: Saving;
  readonly save: (patch: ProfilePatch) => void;
  readonly refuse: (error: ApiError, retryAfter: number | null) => void;
  readonly settle: () => void;
} {
  const client = useApiClient();
  const session = useSession();
  const [saving, setSaving] = useState<Saving>({ kind: 'idle' });

  async function send(patch: ProfilePatch): Promise<void> {
    setSaving({ kind: 'saving' });
    const { data, error, response } = await client.PATCH('/api/v1/users/me', { body: patch });
    if (data === undefined) {
      setSaving({
        kind: 'refused',
        error: apiErrorFrom(response.status, error),
        retryAfter: retryAfterSeconds(response),
      });
      return;
    }
    session.updateAccount(data);
    setSaving({ kind: 'saved' });
  }

  return {
    saving,
    save: (patch): void => {
      work.track(send(patch)).catch((thrown: unknown) => {
        setSaving({ kind: 'refused', error: asApiError(thrown), retryAfter: null });
      });
    },
    refuse: (error, retryAfter): void => {
      setSaving({ kind: 'refused', error, retryAfter });
    },
    settle: (): void => {
      if (saving.kind === 'saved' || saving.kind === 'refused') {
        setSaving({ kind: 'idle' });
      }
    },
  };
}

function AvatarSection({ me, work }: { readonly me: Me; readonly work: PendingWork }): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const inputId = useId();
  const { saving, save, refuse, settle } = useProfileUpdate(work);
  const session = useSession();
  const menuButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const bodyId = useId();
  const [removing, setRemoving] = useState(false);
  const [removal, setRemoval] = useState<Saving>({ kind: 'idle' });
  const [removedNotice, setRemovedNotice] = useState(0);

  function closeRemoval(): void {
    setRemoving(false);
    setRemoval({ kind: 'idle' });
  }

  async function remove(): Promise<void> {
    setRemoval({ kind: 'saving' });
    const { data, error, response } = await client.PATCH('/api/v1/users/me', { body: { avatar_id: null } });
    if (data === undefined) {
      setRemoval({
        kind: 'refused',
        error: apiErrorFrom(response.status, error),
        retryAfter: retryAfterSeconds(response),
      });
      return;
    }
    session.updateAccount(data);
    closeRemoval();
    setRemovedNotice((count) => count + 1);
  }

  async function upload(file: File): Promise<void> {
    const body = new FormData();
    body.append('file', file);
    const { data, error, response } = await client.POST('/api/v1/uploads', {
      params: { query: { context: 'avatar' } },
      body: { file: '' },
      bodySerializer: () => body,
    });
    if (data === undefined) {
      refuse(apiErrorFrom(response.status, error), retryAfterSeconds(response));
      return;
    }
    save({ avatar_id: data.id });
  }

  function onChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (work.busy) {
      return;
    }
    settle();
    setRemovedNotice(0);
    if (file === undefined) {
      return;
    }
    if (file.size > maxAvatarBytes) {
      refuse(apiErrorFrom(413, { error: { code: 'payload_too_large', message: '', request_id: '' } }), null);
      return;
    }
    work.track(upload(file)).catch((thrown: unknown) => {
      refuse(asApiError(thrown), null);
    });
  }

  return (
    <>
      <SettingsSection heading={t('settings.avatar')}>
        {saving.kind === 'refused' ? <FormAlert>{errorMessage(t, saving.error, saving.retryAfter)}</FormAlert> : null}
        {saving.kind === 'saved' ? <FormNotice takeFocus>{t('settings.avatarSaved')}</FormNotice> : null}
        {removedNotice === 0 ? null : <FocusedNotice key={removedNotice} message={t('settings.avatarRemoved')} />}
        <div className="flex flex-wrap items-center gap-6">
          <Avatar
            name={me.name}
            avatarId={me.avatar_id}
            size="profile"
            alt={t('settings.avatarAlt', { name: me.name })}
          />
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <input
                id={inputId}
                type="file"
                accept={acceptedAvatarFiles}
                onChange={onChange}
                onClick={(event) => {
                  if (work.busy) {
                    event.preventDefault();
                  }
                }}
                aria-disabled={work.busy}
                className="peer sr-only"
              />
              <label
                htmlFor={inputId}
                className={`${quietButtonClass} cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus peer-aria-disabled:cursor-default peer-aria-disabled:opacity-60`}
              >
                {t(me.avatar_id === null ? 'settings.chooseAvatar' : 'settings.changeAvatar')}
              </label>
              {me.avatar_id === null ? null : (
                <ActionMenu
                  label={t('settings.avatarActions')}
                  align="fit"
                  unavailable={work.busy}
                  busy={work.busy}
                  buttonRef={menuButton}
                  items={[
                    {
                      label: t('settings.removeAvatar'),
                      danger: true,
                      onChoose: (): void => {
                        settle();
                        setRemovedNotice(0);
                        setRemoving(true);
                      },
                    },
                  ]}
                >
                  <MoreIcon />
                </ActionMenu>
              )}
            </div>
            <p className="text-small text-text-muted">{t('settings.avatarHint')}</p>
            {me.avatar_id === null ? <p className="text-small text-text-muted">{t('settings.noAvatar')}</p> : null}
          </div>
        </div>
      </SettingsSection>
      <SettingsDialog
        open={removing}
        busy={removal.kind === 'saving'}
        labelledBy={headingId}
        describedBy={bodyId}
        returnFocus={menuButton}
        initialFocus={cancelButton}
        onClose={closeRemoval}
      >
        <div className="flex flex-col gap-4">
          <h2 id={headingId} className="text-heading">
            {t('settings.removeAvatarTitle')}
          </h2>
          <p id={bodyId}>{t('settings.removeAvatarBody')}</p>
          {removal.kind === 'refused' ? (
            <FormAlert>{errorMessage(t, removal.error, removal.retryAfter)}</FormAlert>
          ) : null}
          <FormActions>
            <ActionButton
              busy={work.busy}
              className={dangerFilledButtonClass}
              onClick={() => {
                work.track(remove()).catch((thrown: unknown) => {
                  setRemoval({ kind: 'refused', error: asApiError(thrown), retryAfter: null });
                });
              }}
            >
              {t('settings.removeAvatar')}
            </ActionButton>
            <ActionButton
              ref={cancelButton}
              busy={false}
              unavailable={work.busy}
              className={quietButtonClass}
              onClick={closeRemoval}
            >
              {t('settings.cancel')}
            </ActionButton>
          </FormActions>
        </div>
      </SettingsDialog>
    </>
  );
}

function DetailsSection({ me, work }: { readonly me: Me; readonly work: PendingWork }): ReactElement {
  const { t } = useTranslation();
  const bioId = useId();
  const bioErrorId = useId();
  const headingId = useId();
  const { saving, save, settle } = useProfileUpdate(work);
  const error = saving.kind === 'refused' ? saving.error : null;
  const bioError = fieldMessage(t, error, 'bio');
  const bio = useStoredValue<HTMLTextAreaElement>(me.bio ?? '', 0, valueAccess);
  const details = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (window.location.hash !== '#details') return;
    const frame = window.requestAnimationFrame(() => {
      details.current?.querySelector<HTMLInputElement>('input[name="name"]')?.focus();
    });
    return (): void => {
      window.cancelAnimationFrame(frame);
    };
  }, []);
  const [initialBio] = useState(me.bio ?? '');

  function onSubmit(event: SyntheticEvent<HTMLFormElement, SubmitEvent>): void {
    event.preventDefault();
    if (work.busy) {
      return;
    }
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = stringField(data, 'name');
    if (me.role !== 'tutor') {
      save({ name });
      return;
    }
    const subjects = subjectsOf(stringField(data, 'subjects'));
    const subjectsInput = form.elements.namedItem('subjects');
    if (subjectsInput instanceof HTMLInputElement) {
      subjectsInput.value = subjects.join(', ');
    }
    save({ name, bio: stringField(data, 'bio'), subjects });
  }

  return (
    <form
      id="details"
      ref={details}
      onSubmit={onSubmit}
      onChange={settle}
      aria-labelledby={headingId}
      className="flex flex-col gap-4"
    >
      <h2 id={headingId} className="text-heading">
        {t('settings.details')}
      </h2>
      {error === null ? null : (
        <FormAlert>
          {error.fields.length > 0
            ? t('errors.validation_failed')
            : errorMessage(t, error, saving.kind === 'refused' ? saving.retryAfter : null)}
        </FormAlert>
      )}
      <LiveNotice message={saving.kind === 'saved' ? t('settings.saved') : null} />
      <div className="grid gap-4">
        <TextField
          label={t('signUp.name')}
          name="name"
          autoComplete="name"
          maxLength={100}
          defaultValue={me.name}
          error={fieldMessage(t, error, 'name')}
        />
        {me.role === 'tutor' ? (
          <TextField
            label={t('settings.subjects')}
            name="subjects"
            autoComplete="off"
            required={false}
            defaultValue={(me.subjects ?? []).join(', ')}
            hint={t('settings.subjectsHint', { count: maxSubjects })}
            error={fieldMessage(t, error, 'subjects')}
          />
        ) : null}
      </div>
      {me.role === 'tutor' ? (
        <>
          <div className="flex flex-col gap-1">
            <label htmlFor={bioId} className="text-label">
              {t('settings.bio')}
            </label>
            <textarea
              ref={bio}
              id={bioId}
              name="bio"
              maxLength={1000}
              rows={5}
              defaultValue={initialBio}
              aria-invalid={bioError === undefined ? undefined : true}
              aria-describedby={bioError === undefined ? undefined : bioErrorId}
              className={`${fieldClass} py-2`}
            />
            {bioError === undefined ? null : (
              <p id={bioErrorId} className="text-small text-danger">
                {bioError}
              </p>
            )}
          </div>
        </>
      ) : null}
      <div className="flex justify-end">
        <SubmitButton busy={work.busy}>{t('settings.save')}</SubmitButton>
      </div>
    </form>
  );
}

export function ProfileSettingsPage(): ReactElement {
  const me = useSignedInAccount();
  const work = usePendingWork();
  const texts = useFeatureTexts('settings', settingsTextLoaders);

  if (!texts.ready) {
    return (
      <Page>
        <SettingsLayout navigation={false}>
          {texts.failed ? <LoadFailed error={asApiError(undefined)} onRetry={texts.retry} /> : <DelayedLoading />}
        </SettingsLayout>
      </Page>
    );
  }

  return (
    <Page>
      <SettingsLayout>
        <AvatarSection me={me} work={work} />
        <ProfileEmail me={me} />
        <DetailsSection key={me.id} me={me} work={work} />
      </SettingsLayout>
    </Page>
  );
}

function ProfileEmail({ me }: { readonly me: Me }): ReactElement {
  const { t } = useTranslation();
  return (
    <SettingsSection heading={t('settings.email')}>
      <bdi dir="auto" className="max-w-full [overflow-wrap:anywhere]">
        {me.email}
      </bdi>
      <p className="text-small text-text-muted">
        {t(me.email_verified ? 'settings.emailConfirmed' : 'settings.emailNotConfirmed')}
      </p>
    </SettingsSection>
  );
}
