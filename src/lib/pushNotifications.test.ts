import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fromMock, rpcMock, upsertMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  rpcMock: vi.fn(),
  upsertMock: vi.fn(),
}));

vi.mock('./supabaseClient', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
  },
}));

const subscription = {
  endpoint: 'https://push.example/subscription',
  toJSON: () => ({
    endpoint: 'https://push.example/subscription',
    keys: { p256dh: 'p256dh', auth: 'auth' },
  }),
  unsubscribe: vi.fn(),
} as unknown as PushSubscription;

const prepareBrowser = (
  subscribe: ReturnType<typeof vi.fn>,
  permission: NotificationPermission = 'default',
  requestedPermission: NotificationPermission = 'granted'
) => {
  const registration = {
    pushManager: {
      getSubscription: vi.fn().mockResolvedValue(null),
      subscribe,
    },
  } as unknown as ServiceWorkerRegistration;

  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { ready: Promise.resolve(registration) },
  });
  Object.defineProperty(window, 'PushManager', { configurable: true, value: class PushManager {} });
  Object.defineProperty(window, 'Notification', {
    configurable: true,
    value: { permission, requestPermission: vi.fn().mockResolvedValue(requestedPermission) },
  });
};

describe('pushNotifications Safari-compatible subscription flow', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'AQIDBA');
    rpcMock.mockResolvedValue({ error: null });
    upsertMock.mockResolvedValue({ error: null });
    fromMock.mockReturnValue({ upsert: upsertMock });
  });

  it('subscribes directly from the activation so WebKit can show its permission prompt', async () => {
    const subscribe = vi.fn().mockResolvedValue(subscription);
    prepareBrowser(subscribe);
    const { subscribeToPushNotifications } = await import('./pushNotifications');

    await subscribeToPushNotifications('user-1');

    expect(Notification.requestPermission).not.toHaveBeenCalled();
    expect(subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: new Uint8Array([1, 2, 3, 4]),
    });
    expect(rpcMock).toHaveBeenCalledWith(
      'register_push_subscription',
      expect.objectContaining({ p_endpoint: subscription.endpoint })
    );
  });

  it('does not tell the user to visit settings when the subscription prompt is dismissed', async () => {
    const subscribe = vi.fn().mockRejectedValue(new Error('Permission prompt dismissed'));
    prepareBrowser(subscribe, 'default', 'default');
    const { subscribeToPushNotifications } = await import('./pushNotifications');

    await expect(subscribeToPushNotifications('user-1')).rejects.toMatchObject({
      code: 'subscription_failed',
    });
    expect(subscribe).toHaveBeenCalledOnce();
  });

  it('maps an actual notification denial to a permission error', async () => {
    const subscribe = vi.fn();
    prepareBrowser(subscribe, 'denied', 'denied');
    const { subscribeToPushNotifications } = await import('./pushNotifications');

    await expect(subscribeToPushNotifications('user-1')).rejects.toMatchObject({
      code: 'permission_denied',
    });
    expect(Notification.requestPermission).not.toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
  });

  it('explains the minimum iOS version when an installed app has no Push API', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_7 like Mac OS X)',
    });
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { ready: new Promise<ServiceWorkerRegistration>(() => undefined) },
    });
    Object.defineProperty(window, 'Notification', { configurable: true, value: { permission: 'default' } });
    Reflect.deleteProperty(window, 'PushManager');
    const { getPushEnvironment } = await import('./pushNotifications');

    expect(getPushEnvironment()).toBe('ios_requires_update');
  });

  it('does not use browser push APIs in a native app', async () => {
    const subscribe = vi.fn();
    prepareBrowser(subscribe);
    const { Capacitor } = await import('@capacitor/core');
    const native = vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    try {
      const { getPushEnvironment, getCurrentPushSubscription, subscribeToPushNotifications } = await import('./pushNotifications');
      expect(getPushEnvironment()).toBe('unsupported');
      await expect(getCurrentPushSubscription()).resolves.toBeNull();
      await expect(subscribeToPushNotifications('user-1')).rejects.toMatchObject({ code: 'unsupported' });
      expect(subscribe).not.toHaveBeenCalled();
    } finally {
      native.mockRestore();
    }
  });
});
