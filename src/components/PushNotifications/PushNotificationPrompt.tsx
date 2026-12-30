import { LoadingSpinner } from '../common/LoadingSpinner';
import { IosShare, NotificationsActive } from '@mui/icons-material';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PUSH_SUBSCRIPTION_CHANGED_EVENT,
  PushNotificationError,
  VAPID_PUBLIC_KEY,
  getPushEnvironment,
  getNativePushPromptState,
  requestNativePushPermission,
  subscribeToPushNotifications,
  syncCurrentPushSubscription,
} from '../../lib/pushNotifications';
import { isNativeApp } from '../../lib/platform';
import {
  claimAndroidSystemPrompt,
  isAndroidAccountPromptDismissed,
  setAndroidAccountPromptDismissed,
} from '../../lib/androidPushPromptPreference';
import { ModalBase } from '../common/ModalBase';
import './PushNotifications.css';

type PushNotificationPromptProps = {
  userId: string | null;
  enabled: boolean;
};

const getDismissedKey = (userId: string) => `bw-push-prompt-dismissed:${userId}`;

export function PushNotificationPrompt(props: Readonly<PushNotificationPromptProps>) {
  return <PushNotificationPromptForUser key={props.userId} {...props} />;
}

function PushNotificationPromptForUser({ userId, enabled }: Readonly<PushNotificationPromptProps>) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const environment = getPushEnvironment();

  useEffect(() => {
    if (isNativeApp()) {
      setOpen(false);
      setErrorKey(null);
      if (!userId || !enabled || environment !== 'ready') return;

      let cancelled = false;
      let checking = false;
      let initialCheckDone = false;
      let subscriptionChanged = false;
      let timer: number | undefined;
      const checkOnLogin = async () => {
        if (cancelled || checking || document.visibilityState !== 'visible') return;
        checking = true;
        try {
          const state = await getNativePushPromptState();
          if (cancelled || subscriptionChanged || !state || document.visibilityState !== 'visible') return;
          initialCheckDone = true;
          if (state.subscribed) {
            // Existing opt-ins are renewed, not prompted. Revoked system
            // permission is handled by the existing synchronization flow.
            await syncCurrentPushSubscription(userId);
            return;
          }
          if (isAndroidAccountPromptDismissed(userId)) return;
          if (state.permission === 'granted') {
            // Android <= 12, or permission granted outside this account.
            // Permission alone is not consent to register this account.
            setOpen(true);
            return;
          }
          if (state.permission !== 'prompt' || !claimAndroidSystemPrompt()) return;

          const permission = await requestNativePushPermission();
          if (cancelled || subscriptionChanged || permission !== 'granted') return;
          // The user's affirmative system response is an opt-in. Do not
          // request permission a second time and never enroll a stale account.
          try {
            await subscribeToPushNotifications(userId, { requestPermission: false });
          } catch {
            if (!cancelled) {
              setErrorKey('notifications.push.activationError');
              setOpen(true);
            }
          }
        } catch (error) {
          console.error('Could not check native push prompt', error);
        } finally {
          checking = false;
        }
      };
      const schedule = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => void checkOnLogin(), 1800);
      };
      const refresh = () => {
        if (document.visibilityState !== 'visible' || checking) return;
        if (!initialCheckDone) schedule();
        else void syncCurrentPushSubscription(userId).catch(() => undefined);
      };
      const closeOnSubscriptionChange = () => {
        subscriptionChanged = true;
        initialCheckDone = true;
        setOpen(false);
      };
      schedule();
      document.addEventListener('visibilitychange', refresh);
      window.addEventListener(PUSH_SUBSCRIPTION_CHANGED_EVENT, closeOnSubscriptionChange);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
        document.removeEventListener('visibilitychange', refresh);
        window.removeEventListener(PUSH_SUBSCRIPTION_CHANGED_EVENT, closeOnSubscriptionChange);
      };
    }
    if (
      !userId ||
      !enabled ||
      !VAPID_PUBLIC_KEY ||
      environment === 'unsupported' ||
      environment === 'ios_requires_update'
    ) {
      setOpen(false);
      return;
    }

    if (environment === 'ready' && Notification.permission === 'granted') {
      void syncCurrentPushSubscription(userId).catch((error) => {
        console.error('Could not synchronize push subscription', error);
      });
      setOpen(false);
      return;
    }

    if (environment === 'ready' && Notification.permission === 'denied') {
      setOpen(false);
      return;
    }

    if (window.localStorage.getItem(getDismissedKey(userId)) === '1') {
      setOpen(false);
      return;
    }

    const timer = window.setTimeout(() => setOpen(true), 1800);
    return () => window.clearTimeout(timer);
  }, [enabled, environment, userId]);

  const dismiss = () => {
    if (userId) {
      if (isNativeApp()) setAndroidAccountPromptDismissed(userId, true);
      else window.localStorage.setItem(getDismissedKey(userId), '1');
    }
    setOpen(false);
    setErrorKey(null);
  };

  const activate = async () => {
    if (!userId) return;
    setWorking(true);
    setErrorKey(null);
    try {
      await subscribeToPushNotifications(userId);
      if (!isNativeApp()) window.localStorage.setItem(getDismissedKey(userId), '1');
      setOpen(false);
    } catch (error) {
      if (error instanceof PushNotificationError && error.code === 'permission_denied') {
        setErrorKey('notifications.push.permissionDenied');
      } else {
        setErrorKey('notifications.push.activationError');
      }
    } finally {
      setWorking(false);
    }
  };

  const requiresInstall = environment === 'ios_requires_install';

  return (
    <ModalBase
      open={enabled && open}
      onClose={dismiss}
      modalClassName="bw-modal bw-push-prompt-modal"
    >
      <div className="bw-push-prompt-icon" aria-hidden="true">
        {requiresInstall ? <IosShare fontSize="inherit" /> : <NotificationsActive fontSize="inherit" />}
      </div>
      <div className="bw-push-prompt-copy">
        <h2 className="bw-modal-title">
          {t(requiresInstall ? 'notifications.push.installTitle' : 'notifications.push.promptTitle')}
        </h2>
        <p className="bw-modal-subtitle">
          {t(requiresInstall ? 'notifications.push.installDescription' : 'notifications.push.promptDescription')}
        </p>
      </div>
      {requiresInstall ? (
        <ol className="bw-push-install-steps">
          <li>{t('notifications.push.installStepShare')}</li>
          <li>{t('notifications.push.installStepHome')}</li>
          <li>{t('notifications.push.installStepOpen')}</li>
        </ol>
      ) : null}
      {errorKey ? <p className="bw-push-error">{t(errorKey)}</p> : null}
      <div className="bw-push-actions">
        <button type="button" className="bw-btn bw-btn-ghost" onClick={dismiss} disabled={working}>
          {t('notifications.push.notNow')}
        </button>
        {!requiresInstall ? (
          <button type="button" className="bw-btn bw-btn-primary" onClick={() => void activate()} disabled={working}>
            <NotificationsActive fontSize="small" />
            {working ? <LoadingSpinner inline label={t('notifications.push.activating')} /> : t('notifications.push.activate')}
          </button>
        ) : null}
      </div>
    </ModalBase>
  );
}
