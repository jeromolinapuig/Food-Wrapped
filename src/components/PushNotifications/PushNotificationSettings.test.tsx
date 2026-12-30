import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PushNotificationSettings } from './PushNotificationSettings';
import {
  ANDROID_PUSH_INSTALLATION_KEY,
  readAndroidPushStatusCache,
  writeAndroidPushStatusCache,
} from '../../lib/androidPushStatusCache';

const { pushMocks, supabaseMock, platformMock } = vi.hoisted(() => ({
  platformMock: { isNativeApp: vi.fn() },
  pushMocks: {
    getCurrentPushSubscription: vi.fn(),
    getPushPermission: vi.fn(),
    subscribeToPushNotifications: vi.fn(),
    unsubscribeFromPushNotifications: vi.fn(),
  },
  supabaseMock: {
    from: vi.fn(),
    upsert: vi.fn(),
  },
}));

vi.mock('../../lib/pushNotifications', () => ({
  PUSH_SUBSCRIPTION_CHANGED_EVENT: 'bw-push-subscription-changed',
  PushNotificationError: class PushNotificationError extends Error {},
  isPushConfigured: () => true,
  syncCurrentPushSubscription: vi.fn().mockResolvedValue(null),
  getPushEnvironment: () => 'ready',
  ...pushMocks,
}));

vi.mock('../../lib/platform', () => platformMock);

vi.mock('../../lib/supabaseClient', () => ({
  supabase: supabaseMock,
}));

vi.mock('@mui/icons-material', () => ({
  NotificationsActive: () => null,
  NotificationsOff: () => null,
}));

describe('PushNotificationSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    platformMock.isNativeApp.mockReturnValue(false);
    pushMocks.getPushPermission.mockResolvedValue('granted');
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      value: { permission: 'default' },
    });
    pushMocks.getCurrentPushSubscription.mockResolvedValue(null);
    pushMocks.subscribeToPushNotifications.mockResolvedValue({ endpoint: 'endpoint' });
    pushMocks.unsubscribeFromPushNotifications.mockResolvedValue(undefined);
    supabaseMock.upsert.mockResolvedValue({ data: null, error: null });
    supabaseMock.from.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
      upsert: supabaseMock.upsert,
    }));
  });

  it('activates the current device after an explicit click', async () => {
    const user = userEvent.setup();
    render(<PushNotificationSettings userId="user-1" />);

    const activate = await screen.findByRole('button', { name: 'notifications.push.activateDevice' });
    await user.click(activate);

    expect(pushMocks.subscribeToPushNotifications).toHaveBeenCalledWith('user-1');
    expect(await screen.findByText('notifications.push.activated')).toBeInTheDocument();
  });

  it('persists the admin announcement preference separately', async () => {
    const user = userEvent.setup();
    render(<PushNotificationSettings userId="user-1" />);

    const toggles = await screen.findAllByRole('checkbox');
    expect(toggles).toHaveLength(6);
    await user.click(toggles[5]);

    await waitFor(() => {
      expect(supabaseMock.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ admin_announcements_enabled: false }),
        { onConflict: 'user_id' }
      );
    });
  });
  it('persists mentions separately from ordinary comments', async () => {
    const user = userEvent.setup();
    render(<PushNotificationSettings userId="user-1" />);
    const toggles = await screen.findAllByRole('checkbox');
    await waitFor(() => expect(toggles[2]).toBeEnabled());
    await user.click(toggles[2]);
    await waitFor(() => expect(supabaseMock.upsert).toHaveBeenCalledWith(
      expect.objectContaining({mentions_enabled:false,comments_enabled:true}),{onConflict:'user_id'}
    ));
  });
  it('does not show inactive while the first device lookup is pending', async () => {
    let finish!: (value: { endpoint: string }) => void;
    pushMocks.getCurrentPushSubscription.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    render(<PushNotificationSettings userId="user-1" />);
    expect(screen.queryByText('notifications.push.inactive')).not.toBeInTheDocument();
    expect(screen.queryByText('notifications.push.activateDevice')).not.toBeInTheDocument();
    expect(screen.getByRole('button')).toBeDisabled();

    await act(async () => { finish({ endpoint: 'endpoint' }); });
    expect(await screen.findByText('notifications.push.active')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'notifications.push.deactivateDevice' })).toBeEnabled();
  });

  it('shows the last verified Android state immediately, but waits to enable actions', async () => {
    platformMock.isNativeApp.mockReturnValue(true);
    window.localStorage.setItem(ANDROID_PUSH_INSTALLATION_KEY, 'installation-1');
    writeAndroidPushStatusCache('user-1', { subscribed: true, permission: 'granted' });
    let finish!: (value: { endpoint: string } | null) => void;
    pushMocks.getCurrentPushSubscription.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));

    render(<PushNotificationSettings userId="user-1" />);
    expect(screen.getByText('notifications.push.active')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'notifications.push.deactivateDevice' })).toBeDisabled();
    expect(screen.queryByText('notifications.push.inactive')).not.toBeInTheDocument();

    await act(async () => { finish(null); });
    expect(await screen.findByText('notifications.push.inactive')).toBeInTheDocument();
    expect(readAndroidPushStatusCache('user-1')).toEqual({ subscribed: false, permission: 'granted' });
    expect(screen.getByRole('button', { name: 'notifications.push.activateDevice' })).toBeEnabled();
  });

  it('does not turn a failed lookup into an inactive state and allows retry', async () => {
    const user = userEvent.setup();
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    pushMocks.getCurrentPushSubscription.mockRejectedValueOnce(new Error('offline'));
    pushMocks.getCurrentPushSubscription.mockResolvedValueOnce({ endpoint: 'endpoint' });
    render(<PushNotificationSettings userId="user-1" />);
    expect(await screen.findByText('notifications.push.statusUnknown')).toBeInTheDocument();
    expect(screen.queryByText('notifications.push.inactive')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'notifications.push.retryStatus' }));
    expect(await screen.findByText('notifications.push.active')).toBeInTheDocument();
    consoleError.mockRestore();
  });

  it('does not block device status on a pending preference request', async () => {
    let finishPreferences!: (value: { data: null; error: null }) => void;
    supabaseMock.from.mockImplementationOnce(() => ({
      select: () => ({ eq: () => ({ maybeSingle: () => new Promise(resolve => { finishPreferences = resolve; }) }) }),
    }));
    pushMocks.getCurrentPushSubscription.mockResolvedValue({ endpoint: 'endpoint' });
    render(<PushNotificationSettings userId="user-1" />);
    expect(await screen.findByText('notifications.push.active')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'notifications.push.deactivateDevice' })).toBeEnabled();
    expect(screen.getAllByRole('checkbox').every(toggle => (toggle as HTMLInputElement).disabled)).toBe(true);
    await act(async () => { finishPreferences({ data: null, error: null }); });
  });

  it('does not show another account cached state or apply its late response', async () => {
    platformMock.isNativeApp.mockReturnValue(true);
    window.localStorage.setItem(ANDROID_PUSH_INSTALLATION_KEY, 'installation-1');
    writeAndroidPushStatusCache('user-1', { subscribed: true, permission: 'granted' });
    let finishOld!: (value: { endpoint: string }) => void;
    pushMocks.getCurrentPushSubscription.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }));
    pushMocks.getCurrentPushSubscription.mockResolvedValueOnce(null);
    const { rerender } = render(<PushNotificationSettings userId="user-1" />);
    expect(screen.getByText('notifications.push.active')).toBeInTheDocument();

    rerender(<PushNotificationSettings userId="user-2" />);
    expect(screen.queryByText('notifications.push.active')).not.toBeInTheDocument();
    expect(await screen.findByText('notifications.push.inactive')).toBeInTheDocument();
    await act(async () => { finishOld({ endpoint: 'endpoint' }); });
    expect(screen.queryByText('notifications.push.active')).not.toBeInTheDocument();
    expect(readAndroidPushStatusCache('user-2')).toEqual({ subscribed: false, permission: 'granted' });
  });

  it('does not report active when Android permission is denied despite an existing registration', async () => {
    platformMock.isNativeApp.mockReturnValue(true);
    pushMocks.getPushPermission.mockResolvedValue('denied');
    pushMocks.getCurrentPushSubscription.mockResolvedValue({ endpoint: 'endpoint' });
    render(<PushNotificationSettings userId="user-1" />);
    expect(await screen.findByText('notifications.push.inactive')).toBeInTheDocument();
    expect(screen.getByText('notifications.push.androidPermissionDeniedSettings')).toBeInTheDocument();
    expect(screen.queryByText('notifications.push.active')).not.toBeInTheDocument();
  });


  it('remembers an explicit native deactivation for this account', async () => {
    platformMock.isNativeApp.mockReturnValue(true);
    pushMocks.getCurrentPushSubscription.mockResolvedValue({ endpoint: 'endpoint' });
    const user = userEvent.setup();
    render(<PushNotificationSettings userId="user-1" />);
    await user.click(await screen.findByRole('button', { name: 'notifications.push.deactivateDevice' }));
    expect(await screen.findByText('notifications.push.deactivated')).toBeInTheDocument();
    expect(window.localStorage.getItem('bw-android-push-account-prompt-dismissed:user-1')).toBe('1');
    expect(window.localStorage.getItem('bw-android-push-account-prompt-dismissed:user-2')).toBeNull();
  });
});
