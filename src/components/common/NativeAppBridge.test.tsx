import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { NativeAppBridge } from './NativeAppBridge';
import { NOTIFICATION_INBOX_ACTIVITY_EVENT, NOTIFICATION_INBOX_REFRESH_EVENT } from '../../lib/notificationEvents';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  getLaunchUrl: vi.fn(),
  exchange: vi.fn(),
  getSession: vi.fn(),
  close: vi.fn(async () => undefined),
  listeners: new Map<string, (event: { url?: string; isActive?: boolean }) => void>(),
  pushListeners: new Map<string, () => void>(),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.navigate }));
vi.mock('@capacitor/app', () => ({
  App: {
    getLaunchUrl: mocks.getLaunchUrl,
    addListener: vi.fn(async (name: string, callback: (event: { url?: string; isActive?: boolean }) => void) => {
      mocks.listeners.set(name, callback);
      return { remove: async () => { mocks.listeners.delete(name); } };
    }),
  },
}));
vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: {addListener: vi.fn(async (name: string, callback: () => void) => {
    mocks.pushListeners.set(name, callback);
    return {remove:async()=>{mocks.pushListeners.delete(name);}};
  })},
}));
vi.mock('@capacitor/browser', () => ({ Browser: { close: mocks.close } }));
vi.mock('../../lib/supabaseClient', () => ({ supabase: { auth: {
  exchangeCodeForSession: mocks.exchange, getSession: mocks.getSession,
} } }));

describe('native authentication callback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listeners.clear();
    mocks.pushListeners.clear();
    mocks.getLaunchUrl.mockResolvedValue(undefined);
    mocks.exchange.mockResolvedValue({ data: { session: { user: { id: 'alice' } } }, error: null });
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    vi.stubEnv('VITE_NATIVE_AUTH_ENABLED','true');
    vi.stubEnv('VITE_NATIVE_PUSH_ENABLED','false');
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

  it('handles a cold-start OAuth callback only once when delivered again', async () => {
    const url = 'es.burgerwrapped.app://auth/login?code=cold-test-code';
    mocks.getLaunchUrl.mockResolvedValue({ url });
    render(<NativeAppBridge />);
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/', { replace: true }));
    await act(async () => { mocks.listeners.get('appUrlOpen')?.({ url }); });
    expect(mocks.exchange).toHaveBeenCalledTimes(1);
    expect(mocks.exchange).toHaveBeenCalledWith('cold-test-code');
  });

  it('rejects foreign callback URLs and handles a valid warm password recovery', async () => {
    render(<NativeAppBridge />);
    await waitFor(() => expect(mocks.listeners.has('appUrlOpen')).toBe(true));
    await act(async () => {
      mocks.listeners.get('appUrlOpen')?.({ url: 'https://other.invalid/auth/login?code=bad' });
      mocks.listeners.get('appUrlOpen')?.({ url: 'es.burgerwrapped.app://auth/reset-password?code=recovery-test-code' });
    });
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/reset-password', { replace: true }));
    expect(mocks.exchange).toHaveBeenCalledExactlyOnceWith('recovery-test-code');
  });

  it('refreshes authenticated inbox on native resume and incoming push', async () => {
    vi.stubEnv('VITE_NATIVE_PUSH_ENABLED','true');
    vi.spyOn(Capacitor,'isPluginAvailable').mockReturnValue(true);
    const refresh=vi.fn();
    const activity=vi.fn();
    window.addEventListener(NOTIFICATION_INBOX_REFRESH_EVENT,refresh);
    window.addEventListener(NOTIFICATION_INBOX_ACTIVITY_EVENT,activity);
    try {
      const {unmount}=render(<NativeAppBridge/>);
      await waitFor(()=>expect(mocks.pushListeners.has('pushNotificationReceived')).toBe(true));
      await act(async()=>{
        mocks.listeners.get('appStateChange')?.({isActive:false});
        mocks.listeners.get('appStateChange')?.({isActive:true});
        mocks.pushListeners.get('pushNotificationReceived')?.();
      });
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(activity.mock.calls.map(([event])=>event.detail)).toEqual([false,true]);
      unmount();
      await waitFor(()=>expect(mocks.pushListeners.has('pushNotificationReceived')).toBe(false));
    } finally {
      window.removeEventListener(NOTIFICATION_INBOX_REFRESH_EVENT,refresh);
      window.removeEventListener(NOTIFICATION_INBOX_ACTIVITY_EVENT,activity);
    }
  });

  it('shows a recoverable login error when the code exchange fails', async () => {
    mocks.exchange.mockResolvedValue({ data: { session: null }, error: new Error('test failure') });
    mocks.getLaunchUrl.mockResolvedValue({ url: 'es.burgerwrapped.app://auth/login?code=expired-test-code' });
    render(<NativeAppBridge />);
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/login?nativeAuthError=1', { replace: true }));
  });
});
