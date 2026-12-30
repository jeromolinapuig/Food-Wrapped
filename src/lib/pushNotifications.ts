import { supabase } from './supabaseClient';
import { isNativeApp } from './platform';
import { setAndroidAccountPromptDismissed } from './androidPushPromptPreference';
import {
  androidPushEnabled, androidPushPermission, getAndroidPushSubscription,
  registerAndroidPush, requestAndroidPushPermission, unregisterAndroidPush,
} from './nativePushNotifications';

export const VAPID_PUBLIC_KEY = String(import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '').trim();
export const PUSH_SUBSCRIPTION_CHANGED_EVENT = 'bw-push-subscription-changed';

export type PushEnvironment = 'ready' | 'ios_requires_install' | 'ios_requires_update' | 'unsupported';

export class PushNotificationError extends Error {
  readonly code: 'configuration' | 'permission_denied' | 'unsupported' | 'subscription_failed';

  constructor(
    code: PushNotificationError['code'],
    message: string
  ) {
    super(message);
    this.name = 'PushNotificationError';
    this.code = code;
  }
}

const isIos = () => {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
};

const hasPushApis = () => (
  typeof window !== 'undefined' &&
  typeof navigator !== 'undefined' &&
  'Notification' in window &&
  'serviceWorker' in navigator &&
  'PushManager' in window
);

const getNotificationPermission = (): NotificationPermission => Notification.permission;

export const isStandaloneApp = () => {
  if (typeof window === 'undefined') return false;
  const iosStandalone = Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return iosStandalone || window.matchMedia('(display-mode: standalone)').matches;
};

export const getPushEnvironment = (): PushEnvironment => {
  if (androidPushEnabled()) return 'ready';
  if (isNativeApp() || typeof window === 'undefined' || typeof navigator === 'undefined') return 'unsupported';
  if (isIos() && !isStandaloneApp()) return 'ios_requires_install';
  if (isIos() && !hasPushApis()) return 'ios_requires_update';
  if (!hasPushApis()) {
    return 'unsupported';
  }
  return 'ready';
};

let readyServiceWorker: ServiceWorkerRegistration | null = null;
let readyServiceWorkerPromise: Promise<ServiceWorkerRegistration> | null = null;

const getReadyServiceWorker = () => {
  if (readyServiceWorker) return Promise.resolve(readyServiceWorker);
  if (!readyServiceWorkerPromise) {
    readyServiceWorkerPromise = navigator.serviceWorker.ready.then((registration) => {
      readyServiceWorker = registration;
      return registration;
    });
  }
  return readyServiceWorkerPromise;
};

// Keep the registration ready before the user taps the activation button. WebKit
// requires PushManager.subscribe() to be started directly from that user gesture.
if (!isNativeApp() && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  void getReadyServiceWorker().catch(() => undefined);
}

const urlBase64ToUint8Array = (value: string) => {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
};

const dispatchSubscriptionChanged = () => {
  window.dispatchEvent(new CustomEvent(PUSH_SUBSCRIPTION_CHANGED_EVENT));
};

export const getDeviceTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

export const isPushConfigured = () => isNativeApp() ? androidPushEnabled() : Boolean(VAPID_PUBLIC_KEY);

export const getPushPermission = async (): Promise<NotificationPermission> => {
  if (androidPushEnabled()) {
    const permission = await androidPushPermission();
    return permission === 'granted' || permission === 'denied' ? permission : 'default';
  }
  return typeof Notification === 'undefined' ? 'default' : Notification.permission;
};

// Keep the raw Android permission state: "prompt-with-rationale" is not
// a first-time permission request, even though web-style APIs map it to default.
export const getNativePushPromptState = async () => {
  if (!androidPushEnabled()) return null;
  const [permission, subscription] = await Promise.all([
    androidPushPermission(),
    getAndroidPushSubscription(),
  ]);
  return { permission, subscribed: Boolean(subscription) };
};

export const requestNativePushPermission = async () => {
  if (!androidPushEnabled()) return null;
  return (await requestAndroidPushPermission()).receive;
};

export const getCurrentPushSubscription = async () => {
  if (androidPushEnabled()) return getAndroidPushSubscription();
  if (getPushEnvironment() !== 'ready') return null;
  const registration = await getReadyServiceWorker();
  return registration.pushManager.getSubscription();
};

const registerSubscription = async (subscription: PushSubscription, userId: string) => {
  const json = subscription.toJSON();
  const endpoint = json.endpoint ?? subscription.endpoint;
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;

  if (!endpoint || !p256dh || !auth) {
    throw new PushNotificationError('subscription_failed', 'The browser returned an invalid push subscription.');
  }

  const { error } = await supabase.rpc('register_push_subscription', {
    p_endpoint: endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
    p_user_agent: navigator.userAgent,
    p_timezone: getDeviceTimeZone(),
  });

  if (error) {
    throw new PushNotificationError('subscription_failed', error.message);
  }

  const { error: preferencesError } = await supabase
    .from('notification_preferences')
    .upsert(
      { user_id: userId },
      { onConflict: 'user_id', ignoreDuplicates: true }
    );

  if (preferencesError) {
    console.error('Could not initialize notification preferences', preferencesError);
  }
};

export const subscribeToPushNotifications = async (
  userId: string,
  { requestPermission = true }: { requestPermission?: boolean } = {},
) => {
  if (androidPushEnabled()) {
    try {
      const current = await androidPushPermission();
      const permission = current === 'granted' || !requestPermission
        ? current : (await requestAndroidPushPermission()).receive;
      if (permission !== 'granted') throw new PushNotificationError(
        permission === 'denied' ? 'permission_denied' : 'subscription_failed', 'Notification permission was not granted.'
      );
      const subscription = await registerAndroidPush(userId, getDeviceTimeZone());
      setAndroidAccountPromptDismissed(userId, false);
      dispatchSubscriptionChanged();
      return subscription;
    } catch (error) {
      if (error instanceof PushNotificationError) throw error;
      throw new PushNotificationError('subscription_failed', 'Could not register this device.');
    }
  }
  if (!VAPID_PUBLIC_KEY) {
    throw new PushNotificationError('configuration', 'VITE_VAPID_PUBLIC_KEY is not configured.');
  }

  if (getPushEnvironment() !== 'ready') {
    throw new PushNotificationError('unsupported', 'Push notifications are not available in this browser.');
  }

  // In normal UI flows this was populated while the screen was loading. Avoid
  // even a resolved-promise hop on WebKit so subscribe() stays in the tap task.
  const registration = readyServiceWorker ?? await getReadyServiceWorker();
  if (getNotificationPermission() === 'denied') {
    throw new PushNotificationError('permission_denied', 'Notification permission was not granted.');
  }

  // Calling subscribe() is what requests push permission. In WebKit this call must
  // originate from the tap itself; asking through Notification.requestPermission()
  // first can consume the transient user activation before subscribe() is reached.
  // The registration is preloaded above, and the settings screen also waits for it
  // while loading, so this is the first permission-requiring call after the tap.
  let subscription = getNotificationPermission() === 'granted'
    ? await registration.pushManager.getSubscription()
    : null;
  let createdSubscription = false;

  if (!subscription) {
    try {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
      createdSubscription = true;
    } catch (error) {
      if (getNotificationPermission() === 'denied') {
        throw new PushNotificationError('permission_denied', 'Notification permission was not granted.');
      }
      throw new PushNotificationError(
        'subscription_failed',
        error instanceof Error ? error.message : 'The browser could not create a push subscription.'
      );
    }
  }

  try {
    await registerSubscription(subscription, userId);
  } catch (error) {
    if (createdSubscription) {
      await subscription.unsubscribe().catch(() => false);
    }
    throw error;
  }

  dispatchSubscriptionChanged();
  return subscription;
};

export const syncCurrentPushSubscription = async (userId: string) => {
  if (androidPushEnabled()) {
    const subscription = await getAndroidPushSubscription();
    if (!subscription) return null; // No silent opt-in on a new account or device.
    if (await androidPushPermission() !== 'granted') {
      await unregisterAndroidPush();
      dispatchSubscriptionChanged();
      return null;
    }
    return registerAndroidPush(userId, getDeviceTimeZone());
  }
  if (!VAPID_PUBLIC_KEY || getPushEnvironment() !== 'ready' || Notification.permission !== 'granted') {
    return null;
  }
  const subscription = await (await getReadyServiceWorker()).pushManager.getSubscription();
  if (!subscription) return null;
  await registerSubscription(subscription, userId);
  return subscription;
};

export const unsubscribeFromPushNotifications = async () => {
  if (androidPushEnabled()) {
    await unregisterAndroidPush();
    dispatchSubscriptionChanged();
    return;
  }
  if (getPushEnvironment() !== 'ready') return;
  const subscription = await (await getReadyServiceWorker()).pushManager.getSubscription();
  if (!subscription) return;

  const { error } = await supabase.rpc('unregister_push_subscription', {
    p_endpoint: subscription.endpoint,
  });
  if (error) {
    throw new PushNotificationError('subscription_failed', error.message);
  }

  await subscription.unsubscribe();
  dispatchSubscriptionChanged();
};

export const unregisterCurrentPushSubscription = async () => {
  if (androidPushEnabled()) {
    await unsubscribeFromPushNotifications();
    return;
  }
  try {
    await unsubscribeFromPushNotifications();
  } catch (error) {
    console.error('Could not unregister push subscription', error);
  }
};
