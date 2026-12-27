import { createContext, type ReactElement, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { quietButtonClass } from '../../components/ui/Form.tsx';
import { accessSessionID } from '../../lib/api/accessSessionID.ts';
import { sessionBoundPushClient } from '../../lib/push/pushSession.ts';
import { useSession } from '../../lib/api/session.ts';
import { browserPushDevice, type PushDevice } from '../../lib/push/pushDevice.ts';
import { type PushActionState, PushSubscriptionControl, pushSubscriptionAPI } from '../../lib/push/pushSubscription.ts';

export const PushDeviceContext = createContext<PushDevice>(browserPushDevice);

export function DeviceNotifications({
  publicKey,
  accountId,
  epoch,
  sessionId,
}: {
  readonly publicKey: string;
  readonly accountId: string;
  readonly epoch: number;
  readonly sessionId: string;
}): ReactElement {
  const { t } = useTranslation();
  const heading = useId();
  const statusId = useId();
  const guidance = useId();
  const [status, setStatus] = useState<PushActionState | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(false);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const device = useContext(PushDeviceContext);
  const session = useSession();

  const control = useMemo(() => {
    const current = (): boolean => {
      const state = session.snapshot();
      return (
        session.currentEpoch() === epoch &&
        accessSessionID(session.currentAccessToken()) === sessionId &&
        state.kind === 'signedIn' &&
        state.me.id === accountId &&
        state.me.web_push?.public_key === publicKey
      );
    };
    return new PushSubscriptionControl({
      api: pushSubscriptionAPI(sessionBoundPushClient(session, current)),
      device,
      publicKey,
      sessionId,
      current,
      language: (): 'ru' | 'en' => {
        const state = session.snapshot();
        return state.kind === 'signedIn' ? state.me.language : 'en';
      },
    });
  }, [device, session, accountId, epoch, publicKey, sessionId]);

  useEffect(() => {
    if (!device.available) return;
    let active = true;
    void control.read().then(
      (result) => {
        if (active && result !== 'departed') {
          setStatus(result);
          setEnabled(result === 'saveUnknown' ? null : result === 'on');
        }
      },
      () => {
        if (active) setStatus('readFailed');
      },
    );
    return (): void => {
      active = false;
    };
  }, [control, device]);

  function action(): void {
    if (busy.current || status === null) return;
    busy.current = true;
    setSaving(true);
    const result =
      status === 'readFailed'
        ? control.read().catch((): PushActionState => 'readFailed')
        : status === 'cleanupFailed'
          ? control.retryCleanup()
          : enabled !== false
            ? control.disable()
            : control.enable();
    void result
      .then(
        (next) => {
          if (next === 'departed') return;
          setStatus(next);
          if (next === 'on') setEnabled(true);
          if (next === 'saveUnknown') setEnabled(null);
          if (next === 'off' || next === 'cleanupFailed') setEnabled(false);
        },
        () => {
          if (session.currentEpoch() === epoch) setStatus('saveFailed');
        },
      )
      .finally(() => {
        busy.current = false;
        if (session.currentEpoch() === epoch) setSaving(false);
      });
  }

  const notice =
    status === 'denied'
      ? 'denied'
      : enabled === null
        ? 'saveUnknown'
        : status === 'readFailed' || status === 'saveFailed' || status === 'disableFailed' || status === 'cleanupFailed'
          ? 'saveFailed'
          : null;

  return (
    <section aria-labelledby={heading} className="mt-6 flex max-w-reading flex-col gap-3">
      <h2 id={heading} className="text-heading">
        {t('emailSettings.device.heading')}
      </h2>
      {device.available ? (
        <>
          <p id={statusId} role="status" className="text-small text-text-muted">
            {status === null || status === 'readFailed' || enabled === null
              ? ''
              : t(enabled ? 'emailSettings.device.on' : 'emailSettings.device.off')}
          </p>
          <button
            type="button"
            className={`${quietButtonClass} self-start`}
            aria-describedby={notice === null ? statusId : `${statusId} ${guidance}`}
            aria-busy={saving}
            aria-disabled={saving || status === null}
            onClick={action}
          >
            {t(
              status === 'cleanupFailed' || status === 'readFailed'
                ? 'emailSettings.retry'
                : enabled !== false
                  ? 'emailSettings.device.disable'
                  : 'emailSettings.device.enable',
            )}
          </button>
          {notice === null ? null : (
            <p id={guidance} role="alert" className="text-small text-danger">
              {t(`emailSettings.device.${notice}`)}
            </p>
          )}
        </>
      ) : (
        <p role="status" className="text-small text-text-muted">
          {t('emailSettings.device.unavailable')}
        </p>
      )}
      <p className="text-small text-text-muted">{t('emailSettings.device.guide')}</p>
    </section>
  );
}
