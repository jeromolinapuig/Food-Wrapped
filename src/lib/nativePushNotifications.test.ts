import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import {
  ANDROID_PUSH_INSTALLATION_KEY, readAndroidPushStatusCache, writeAndroidPushStatusCache,
} from './androidPushStatusCache';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(), getSession: vi.fn(), listeners: new Map<string, (value: unknown) => void>(),
}));
vi.mock('./supabaseClient', () => ({
  supabase: { rpc: mocks.rpc, auth: { getSession: mocks.getSession } },
}));
vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: {
    addListener: vi.fn(async (name: string, listener: (value: unknown) => void) => {
      mocks.listeners.set(name, listener);
      return { remove: async () => { mocks.listeners.delete(name); } };
    }),
    createChannel: vi.fn(async () => undefined),
    register: vi.fn(async () => { mocks.listeners.get('registration')?.({ value: 'synthetic-device-token-1234567890' }); }),
    unregister: vi.fn(async () => undefined),
    removeAllDeliveredNotifications: vi.fn(async () => undefined),
    checkPermissions: vi.fn(async () => ({ receive: 'granted' })),
    requestPermissions: vi.fn(async () => ({ receive: 'granted' })),
  },
}));

describe('native Android push opt-in', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mocks.listeners.clear();
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    vi.spyOn(Capacitor, 'isPluginAvailable').mockReturnValue(true);
    vi.stubEnv('VITE_NATIVE_PUSH_ENABLED', 'true');
    mocks.getSession.mockResolvedValue({ data: { session: { user: { id: 'alice' } } } });
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    vi.mocked(PushNotifications.checkPermissions).mockResolvedValue({ receive: 'granted' });
    vi.mocked(PushNotifications.requestPermissions).mockResolvedValue({ receive: 'granted' });
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

  it('uses the native feature only in configured Android builds', async () => {
    const { androidPushEnabled } = await import('./nativePushNotifications');
    expect(androidPushEnabled()).toBe(true);
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('ios');
    expect(androidPushEnabled()).toBe(false);
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    vi.stubEnv('VITE_NATIVE_PUSH_ENABLED', 'false');
    expect(androidPushEnabled()).toBe(false);
  });

  it('does not enroll an installation on launch without explicit opt-in', async () => {
    const { syncCurrentPushSubscription } = await import('./pushNotifications');
    await expect(syncCurrentPushSubscription('alice')).resolves.toBeNull();
    expect(PushNotifications.register).not.toHaveBeenCalled();
    expect(PushNotifications.requestPermissions).not.toHaveBeenCalled();
  });

  it('registers only after the native token arrives and removes listeners', async () => {
    const { subscribeToPushNotifications } = await import('./pushNotifications');
    await expect(subscribeToPushNotifications('alice')).resolves.toEqual({ endpoint: 'fcm:synthetic-device-token-1234567890' });
    expect(mocks.rpc).toHaveBeenCalledWith('register_android_push_subscription', expect.objectContaining({
      p_token: 'synthetic-device-token-1234567890', p_user_id: 'alice',
      p_installation_id: expect.any(String),
    }));
    expect(mocks.listeners.size).toBe(0);
  });

  it('does not register when the native permission is denied', async () => {
    vi.mocked(PushNotifications.checkPermissions).mockResolvedValue({ receive: 'denied' });
    vi.mocked(PushNotifications.requestPermissions).mockResolvedValue({ receive: 'denied' });
    const { subscribeToPushNotifications } = await import('./pushNotifications');
    await expect(subscribeToPushNotifications('alice')).rejects.toMatchObject({ code: 'permission_denied' });
    expect(PushNotifications.register).not.toHaveBeenCalled();
  });

  it('rejects a registration if the authenticated account changed', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: { user: { id: 'bob' } } } });
    const { registerAndroidPush } = await import('./nativePushNotifications');
    await expect(registerAndroidPush('alice', 'UTC')).rejects.toThrow('Session changed');
    expect(mocks.rpc).not.toHaveBeenCalledWith('register_android_push_subscription', expect.anything());
  });

  it('removes the server registration before unregistering the native device', async () => {
    const { unregisterAndroidPush } = await import('./nativePushNotifications');
    window.localStorage.setItem(ANDROID_PUSH_INSTALLATION_KEY, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
    writeAndroidPushStatusCache('alice', { subscribed: true, permission: 'granted' });
    await unregisterAndroidPush();
    expect(readAndroidPushStatusCache('alice')).toBeNull();
    expect(mocks.rpc).toHaveBeenCalledWith('unregister_android_push_subscription', expect.objectContaining({ p_user_id: 'alice' }));
    expect(PushNotifications.unregister).toHaveBeenCalledOnce();
    expect(PushNotifications.removeAllDeliveredNotifications).toHaveBeenCalledOnce();
    expect(mocks.rpc.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(PushNotifications.unregister).mock.invocationCallOrder[0]);
  });

  it('does not report logout as complete if server removal fails', async () => {
    const { unregisterAndroidPush } = await import('./nativePushNotifications');
    mocks.rpc.mockResolvedValue({ error: { message: 'offline' } });
    await expect(unregisterAndroidPush()).rejects.toThrow('Could not remove');
    expect(PushNotifications.unregister).not.toHaveBeenCalled();
  });

  it('does not issue a second permission request after an affirmative system response', async () => {
    const { subscribeToPushNotifications } = await import('./pushNotifications');
    vi.mocked(PushNotifications.checkPermissions).mockResolvedValue({ receive: 'prompt' });
    await expect(subscribeToPushNotifications('alice', { requestPermission: false })).rejects.toMatchObject({ code: 'subscription_failed' });
    expect(PushNotifications.requestPermissions).not.toHaveBeenCalled();
    expect(PushNotifications.register).not.toHaveBeenCalled();
  });

  it('does not repeat a native permission request already in progress', async () => {
    const { requestAndroidPushPermission } = await import('./nativePushNotifications');
    await Promise.all([requestAndroidPushPermission(), requestAndroidPushPermission()]);
    expect(PushNotifications.requestPermissions).toHaveBeenCalledOnce();
  });

  it('clears only the activated account opt-out after explicit activation', async () => {
    const { subscribeToPushNotifications } = await import('./pushNotifications');
    const { setAndroidAccountPromptDismissed, isAndroidAccountPromptDismissed } = await import('./androidPushPromptPreference');
    setAndroidAccountPromptDismissed('alice', true);
    setAndroidAccountPromptDismissed('bob', true);
    await subscribeToPushNotifications('alice');
    expect(isAndroidAccountPromptDismissed('alice')).toBe(false);
    expect(isAndroidAccountPromptDismissed('bob')).toBe(true);
  });
});
