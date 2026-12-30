import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { supabase } from './supabaseClient';
import { claimAndroidSystemPrompt } from './androidPushPromptPreference';
import { ANDROID_PUSH_INSTALLATION_KEY, clearAndroidPushStatusCache } from './androidPushStatusCache';

export const androidPushEnabled = () => Capacitor.isNativePlatform() &&
  Capacitor.getPlatform() === 'android' &&
  String(import.meta.env.VITE_NATIVE_PUSH_ENABLED ?? '').toLowerCase() === 'true' &&
  Capacitor.isPluginAvailable('PushNotifications');

const installationId = () => {
  const existing = localStorage.getItem(ANDROID_PUSH_INSTALLATION_KEY);
  if (existing && /^[0-9a-f-]{36}$/i.test(existing)) return existing;
  const id = crypto.randomUUID();
  localStorage.setItem(ANDROID_PUSH_INSTALLATION_KEY, id);
  return id;
};

export const androidPushPermission = async () => (await PushNotifications.checkPermissions()).receive;

export const getAndroidPushSubscription = async () => {
  const { data, error } = await supabase.rpc('get_android_push_subscription', { p_installation_id: installationId() });
  if (error) throw new Error('Could not check device registration');
  return typeof data === 'string' && data.startsWith('fcm:') ? { endpoint: data } : null;
};

// Install both listeners before asking the platform for a registration token.
// The plugin resolves register() before the token is available.
async function requestToken(): Promise<string> {
  const handles: PluginListenerHandle[] = [];
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let succeed!: (token: string) => void;
  let fail!: (error: Error) => void;
  const result = new Promise<string>((resolve, reject) => { succeed = resolve; fail = reject; });
  // A retained native event may arrive while the second listener is being added.
  void result.catch(() => undefined);
  try {
    handles.push(await PushNotifications.addListener('registration', ({ value }) => {
      if (/^[A-Za-z0-9_:-]{20,4096}$/.test(value)) succeed(value);
      else fail(new Error('Invalid device token'));
    }));
    handles.push(await PushNotifications.addListener('registrationError', () => fail(new Error('Device registration failed'))));
    timeout = setTimeout(() => fail(new Error('Device registration timed out')), 15000);
    await PushNotifications.register();
    return await result;
  } finally {
    clearTimeout(timeout);
    await Promise.all(handles.map(handle => handle.remove().catch(() => undefined)));
  }
}

let pending: Promise<{ endpoint: string }> | null = null;
let pendingUser: string | null = null;
let removing = false;
export function registerAndroidPush(userId: string, timezone: string) {
  if (removing) return Promise.reject(new Error('Device removal in progress'));
  if (pending) return pendingUser === userId ? pending : Promise.reject(new Error('Session changed during registration'));
  pendingUser = userId;
  pending = (async () => {
    await PushNotifications.createChannel({ id: 'burger-wrapped', name: 'Burger Wrapped', importance: 4 });
    const token = await requestToken();
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session?.user.id !== userId) throw new Error('Session changed during registration');
    const { error } = await supabase.rpc('register_android_push_subscription', {
      p_installation_id: installationId(), p_token: token, p_timezone: timezone, p_user_id: userId,
    });
    if (error) throw new Error('Could not register this device');
    return { endpoint: 'fcm:' + token };
  })().finally(() => { pending = null; pendingUser = null; });
  return pending;
}

export async function unregisterAndroidPush() {
  if (removing) throw new Error('Device removal in progress');
  removing = true;
  try {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user.id;
    if (!userId) throw new Error('Authentication required');
    // Finish any registration before removal to avoid an in-flight write resurrecting it.
    await pending?.catch(() => undefined);
    const { error } = await supabase.rpc('unregister_android_push_subscription', {
      p_installation_id: installationId(), p_user_id: userId,
    });
    if (error) throw new Error('Could not remove this device registration');
    clearAndroidPushStatusCache();
    await PushNotifications.unregister();
    await PushNotifications.removeAllDeliveredNotifications().catch(() => undefined);
  } finally { removing = false; }
}

// A manual activation and the login prompt may overlap. Only one native
// permission request should be outstanding at any time.
let permissionRequest: ReturnType<typeof PushNotifications.requestPermissions> | null = null;
export const requestAndroidPushPermission = () => {
  if (!permissionRequest) {
    claimAndroidSystemPrompt();
    permissionRequest = PushNotifications.requestPermissions().finally(() => { permissionRequest = null; });
  }
  return permissionRequest;
};
