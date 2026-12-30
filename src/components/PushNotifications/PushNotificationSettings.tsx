import { LoadingSpinner } from '../common/LoadingSpinner';
import { NotificationsActive, NotificationsOff } from '@mui/icons-material';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../lib/supabaseClient';
import { isNativeApp } from '../../lib/platform';
import { setAndroidAccountPromptDismissed } from '../../lib/androidPushPromptPreference';
import {
  PUSH_SUBSCRIPTION_CHANGED_EVENT,
  PushNotificationError,
  isPushConfigured,
  getPushPermission,
  getCurrentPushSubscription,
  getPushEnvironment,
  subscribeToPushNotifications,
  unsubscribeFromPushNotifications,
} from '../../lib/pushNotifications';
import {
  type DevicePushStatus,
  readAndroidPushStatusCache,
  writeAndroidPushStatusCache,
} from '../../lib/androidPushStatusCache';
import './PushNotifications.css';

type PushNotificationSettingsProps = {
  userId: string;
};

type NotificationPreferences = {
  likes_enabled: boolean;
  comments_enabled: boolean;
  mentions_enabled: boolean;
  follows_enabled: boolean;
  group_invites_enabled: boolean;
  admin_announcements_enabled: boolean;
};

const DEFAULT_PREFERENCES: NotificationPreferences = {
  likes_enabled: true,
  comments_enabled: true,
  mentions_enabled: true,
  follows_enabled: true,
  group_invites_enabled: true,
  admin_announcements_enabled: true,
};

const preferenceOptions: Array<{ key: keyof NotificationPreferences; label: string }> = [
  { key: 'likes_enabled', label: 'likes' },
  { key: 'comments_enabled', label: 'comments' },
  { key: 'mentions_enabled', label: 'mentions' },
  { key: 'follows_enabled', label: 'follows' },
  { key: 'group_invites_enabled', label: 'groupInvites' },
  { key: 'admin_announcements_enabled', label: 'adminAnnouncements' },
];

export function PushNotificationSettings(props: Readonly<PushNotificationSettingsProps>) {
  // A different account must start with its own status, even if React reuses the parent.
  return <PushNotificationSettingsForUser key={props.userId} {...props} />;
}

function PushNotificationSettingsForUser({ userId }: Readonly<PushNotificationSettingsProps>) {
  const { t } = useTranslation();
  const nativeConfigured = isNativeApp() && isPushConfigured();
  const environment = getPushEnvironment();
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES);
  const [status, setStatus] = useState<DevicePushStatus | null>(() =>
    nativeConfigured ? readAndroidPushStatusCache(userId) : null
  );
  const [checking, setChecking] = useState(true);
  const [statusError, setStatusError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const mounted = useRef(false);
  const requestId = useRef(0);

  const subscribed = status?.subscribed === true;
  const permission = status?.permission ?? 'default';

  const saveStatus = useCallback((next: DevicePushStatus) => {
    setStatus(next);
    if (nativeConfigured) writeAndroidPushStatusCache(userId, next);
  }, [nativeConfigured, userId]);

  const refreshSubscription = useCallback(async () => {
    const id = ++requestId.current;
    setChecking(true);
    setStatusError(false);
    try {
      // Read the current permission and registration independently of preferences
      // and FCM token renewal (handled by the app-level prompt on login/resume).
      const [currentPermission, subscription] = await Promise.all([
        getPushPermission(),
        getCurrentPushSubscription(),
      ]);
      if (!mounted.current || requestId.current !== id) return;
      saveStatus({ permission: currentPermission, subscribed: Boolean(subscription) });
    } catch (error) {
      if (!mounted.current || requestId.current !== id) return;
      console.error('Could not check notification status', error);
      // A failed check is not evidence that the device has been unsubscribed.
      setStatusError(true);
    } finally {
      if (mounted.current && requestId.current === id) setChecking(false);
    }
  }, [saveStatus]);

  useEffect(() => {
    mounted.current = true;
    const refresh = () => void refreshSubscription();
    const refreshOnResume = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    refresh();
    window.addEventListener(PUSH_SUBSCRIPTION_CHANGED_EVENT, refresh);
    document.addEventListener('visibilitychange', refreshOnResume);
    return () => {
      mounted.current = false;
      requestId.current += 1;
      window.removeEventListener(PUSH_SUBSCRIPTION_CHANGED_EVENT, refresh);
      document.removeEventListener('visibilitychange', refreshOnResume);
    };
  }, [refreshSubscription]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const { data, error } = await supabase
          .from('notification_preferences')
          .select('likes_enabled, comments_enabled, mentions_enabled, follows_enabled, group_invites_enabled, admin_announcements_enabled')
          .eq('user_id', userId)
          .maybeSingle();
        if (cancelled) return;
        if (error) throw error;
        if (data) setPreferences(data as NotificationPreferences);
      } catch (error) {
        if (cancelled) return;
        console.error('Could not load notification preferences', error);
        setNotice('notifications.push.preferencesError');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [userId]);

  const toggleSubscription = async () => {
    if (checking || statusError || !status) return;
    setWorking(true);
    setNotice(null);
    const applyResult = (next: DevicePushStatus) => {
      // The subscription-change event may have started a read before this
      // action completed. Its result must not replace the newer user action.
      requestId.current += 1;
      saveStatus(next);
      setStatusError(false);
      setChecking(false);
    };
    try {
      if (subscribed) {
        await unsubscribeFromPushNotifications();
        if (nativeConfigured) setAndroidAccountPromptDismissed(userId, true);
        if (!mounted.current) return;
        applyResult({ subscribed: false, permission });
        setNotice('notifications.push.deactivated');
      } else {
        await subscribeToPushNotifications(userId);
        if (!mounted.current) return;
        applyResult({ subscribed: true, permission: 'granted' });
        setNotice('notifications.push.activated');
      }
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof PushNotificationError && error.code === 'permission_denied') {
        setNotice('notifications.push.permissionDenied');
        applyResult({ subscribed, permission: 'denied' });
      } else {
        setNotice('notifications.push.activationError');
        void refreshSubscription();
      }
    } finally {
      if (mounted.current) setWorking(false);
    }
  };

  const updatePreference = async (key: keyof NotificationPreferences, enabled: boolean) => {
    const previous = preferences;
    const next = { ...preferences, [key]: enabled };
    setPreferences(next);
    setNotice(null);

    const { error } = await supabase
      .from('notification_preferences')
      .upsert(
        { user_id: userId, push_enabled: true, ...next, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      );

    if (error) {
      setPreferences(previous);
      setNotice('notifications.push.preferencesError');
    }
  };

  const active = subscribed && permission === 'granted';
  const statusKey = statusError ? 'statusUnknown' : !status ? 'updating' : active ? 'active' : 'inactive';
  const unavailableKey = isNativeApp() && !isPushConfigured() ? 'nativePending' : !isPushConfigured()
    ? 'configurationMissing'
    : environment === 'ios_requires_install'
      ? 'installDescription'
      : environment === 'ios_requires_update'
        ? 'iosRequiresUpdate'
      : environment === 'unsupported'
        ? 'unsupported'
        : permission === 'denied'
          ? (isNativeApp() ? 'androidPermissionDeniedSettings' : 'permissionDeniedSettings')
          : null;
  const canToggleSubscription = !unavailableKey || subscribed;
  const displayActive = active && !statusError;
  const pendingInitialStatus = checking && !status;

  return (
    <section className="bw-push-settings" aria-labelledby="push-settings-title">
      <div className="bw-push-settings-header">
        <div>
          <div className="bw-label" id="push-settings-title">{t('notifications.push.settingsTitle')}</div>
          <p className="bw-helper">{t('notifications.push.settingsDescription')}</p>
        </div>
        <span className={`bw-push-status ${displayActive ? 'is-active' : ''}`} aria-live="polite">
          {pendingInitialStatus ? (
            <LoadingSpinner inline label={t('notifications.push.updating')} />
          ) : statusError ? null : displayActive ? <NotificationsActive fontSize="small" /> : <NotificationsOff fontSize="small" />}
          {t(`notifications.push.${statusKey}`)}
        </span>
      </div>

      {unavailableKey ? <p className="bw-push-info">{t(`notifications.push.${unavailableKey}`)}</p> : null}
      {statusError ? <p className="bw-helper" role="status">{t('notifications.push.statusCheckError')}</p> : null}

      <button
        type="button"
        className={`bw-btn ${(subscribed || !status || statusError) ? 'bw-btn-ghost' : 'bw-btn-primary'}`}
        onClick={() => { if (statusError) void refreshSubscription(); else void toggleSubscription(); }}
        disabled={checking || working || (!statusError && (!status || !canToggleSubscription))}
      >
        {working || pendingInitialStatus
          ? <LoadingSpinner inline label={t('notifications.push.updating')} />
          : statusError ? t('notifications.push.retryStatus')
            : t(subscribed ? 'notifications.push.deactivateDevice' : 'notifications.push.activateDevice')}
      </button>

      <div className="bw-push-preferences" aria-busy={loading}>
        <div className="bw-push-preferences-title">{t('notifications.push.receiveTitle')}</div>
        {preferenceOptions.map((option) => (
          <div className="bw-push-preference-row" key={option.key}>
            <span>{t(`notifications.push.preference.${option.label}`)}</span>
            <label className="bw-switch">
              <input
                type="checkbox"
                checked={preferences[option.key]}
                onChange={(event) => void updatePreference(option.key, event.target.checked)}
                disabled={loading}
              />
              <span className="bw-switch-slider" aria-hidden="true" />
            </label>
          </div>
        ))}
      </div>

      {notice ? <p className="bw-helper bw-push-settings-notice">{t(notice)}</p> : null}
    </section>
  );
}
