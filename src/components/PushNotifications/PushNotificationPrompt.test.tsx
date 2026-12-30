import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PushNotificationPrompt } from './PushNotificationPrompt';

const { pushMocks, platformMock, environmentMock } = vi.hoisted(() => ({
  platformMock: { isNativeApp: vi.fn() },
  environmentMock: vi.fn(),
  pushMocks: {
    getNativePushPromptState: vi.fn(),
    requestNativePushPermission: vi.fn(),
    subscribeToPushNotifications: vi.fn(),
    syncCurrentPushSubscription: vi.fn(),
  },
}));

vi.mock('../../lib/pushNotifications', () => ({
  PushNotificationError: class PushNotificationError extends Error {},
  VAPID_PUBLIC_KEY: 'public-key',
  PUSH_SUBSCRIPTION_CHANGED_EVENT: 'bw-push-subscription-changed',
  getPushEnvironment: environmentMock,
  ...pushMocks,
}));

vi.mock('../../lib/platform', () => platformMock);

vi.mock('@mui/icons-material', () => ({
  IosShare: () => null,
  NotificationsActive: () => null,
}));

describe('PushNotificationPrompt', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    platformMock.isNativeApp.mockReturnValue(false);
    environmentMock.mockReturnValue('ready');
    pushMocks.getNativePushPromptState.mockResolvedValue({ permission: 'prompt', subscribed: false });
    pushMocks.requestNativePushPermission.mockResolvedValue('granted');
    window.localStorage.clear();
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      value: { permission: 'default' },
    });
    pushMocks.subscribeToPushNotifications.mockResolvedValue({ endpoint: 'endpoint' });
    pushMocks.syncCurrentPushSubscription.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('preserves the web permission flow initiated by a user click', async () => {
    render(<PushNotificationPrompt userId="user-1" enabled />);

    expect(pushMocks.subscribeToPushNotifications).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'notifications.push.activate' }));
      await Promise.resolve();
    });

    expect(pushMocks.subscribeToPushNotifications).toHaveBeenCalledWith('user-1');
    expect(window.localStorage.getItem('bw-push-prompt-dismissed:user-1')).toBe('1');
  });

  const waitForPrompt = async () => {
    await act(async () => { await vi.advanceTimersByTimeAsync(1800); });
  };

  it('uses the Android system dialog once and activates the account when granted', async () => {
    platformMock.isNativeApp.mockReturnValue(true);
    const { rerender } = render(<PushNotificationPrompt userId="user-1" enabled />);
    expect(pushMocks.requestNativePushPermission).not.toHaveBeenCalled();
    await waitForPrompt();
    expect(pushMocks.requestNativePushPermission).toHaveBeenCalledOnce();
    expect(pushMocks.subscribeToPushNotifications).toHaveBeenCalledExactlyOnceWith('user-1', { requestPermission: false });
    expect(screen.queryByRole('button', { name: 'notifications.push.activate' })).not.toBeInTheDocument();

    rerender(<PushNotificationPrompt userId={null} enabled={false} />);
    rerender(<PushNotificationPrompt userId="user-1" enabled />);
    await waitForPrompt();
    expect(pushMocks.requestNativePushPermission).toHaveBeenCalledOnce();
  });

  it.each(['denied', 'prompt', 'prompt-with-rationale'])('does not enroll or repeat the system dialogue on %s', async (permission) => {
    platformMock.isNativeApp.mockReturnValue(true);
    pushMocks.requestNativePushPermission.mockResolvedValue(permission);
    const { rerender } = render(<PushNotificationPrompt userId="user-1" enabled />);
    await waitForPrompt();
    expect(pushMocks.requestNativePushPermission).toHaveBeenCalledOnce();
    expect(pushMocks.subscribeToPushNotifications).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'notifications.push.activate' })).not.toBeInTheDocument();
    rerender(<PushNotificationPrompt userId="user-2" enabled />);
    await waitForPrompt();
    expect(pushMocks.requestNativePushPermission).toHaveBeenCalledOnce();
    expect(pushMocks.subscribeToPushNotifications).not.toHaveBeenCalled();
  });

  it.each(['denied', 'prompt-with-rationale'])('does not automatically ask again with an existing %s permission', async (permission) => {
    platformMock.isNativeApp.mockReturnValue(true);
    pushMocks.getNativePushPromptState.mockResolvedValue({ permission, subscribed: false });
    render(<PushNotificationPrompt userId="user-1" enabled />);
    await waitForPrompt();
    expect(pushMocks.requestNativePushPermission).not.toHaveBeenCalled();
    expect(pushMocks.subscribeToPushNotifications).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'notifications.push.activate' })).not.toBeInTheDocument();
  });

  it('uses the existing account dialog when system permission is already granted', async () => {
    platformMock.isNativeApp.mockReturnValue(true);
    pushMocks.getNativePushPromptState.mockResolvedValue({ permission: 'granted', subscribed: false });
    render(<PushNotificationPrompt userId="user-1" enabled />);
    await waitForPrompt();
    expect(pushMocks.requestNativePushPermission).not.toHaveBeenCalled();
    expect(pushMocks.subscribeToPushNotifications).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'notifications.push.activate' })); });
    expect(pushMocks.subscribeToPushNotifications).toHaveBeenCalledExactlyOnceWith('user-1');
  });

  it('remembers dismissal per account without suppressing a different account', async () => {
    platformMock.isNativeApp.mockReturnValue(true);
    pushMocks.getNativePushPromptState.mockResolvedValue({ permission: 'granted', subscribed: false });
    const { rerender } = render(<PushNotificationPrompt userId="user-1" enabled />);
    await waitForPrompt();
    fireEvent.click(screen.getByRole('button', { name: 'notifications.push.notNow' }));
    expect(window.localStorage.getItem('bw-android-push-account-prompt-dismissed:user-1')).toBe('1');
    rerender(<PushNotificationPrompt userId="user-2" enabled />);
    await waitForPrompt();
    expect(screen.getByRole('button', { name: 'notifications.push.activate' })).toBeInTheDocument();
    rerender(<PushNotificationPrompt userId="user-1" enabled />);
    await waitForPrompt();
    expect(screen.queryByRole('button', { name: 'notifications.push.activate' })).not.toBeInTheDocument();
    expect(pushMocks.subscribeToPushNotifications).not.toHaveBeenCalled();
  });

  it('only synchronizes an existing subscription, even if permission has been revoked', async () => {
    platformMock.isNativeApp.mockReturnValue(true);
    pushMocks.getNativePushPromptState.mockResolvedValue({ permission: 'denied', subscribed: true });
    render(<PushNotificationPrompt userId="user-1" enabled />);
    await waitForPrompt();
    expect(pushMocks.syncCurrentPushSubscription).toHaveBeenCalledExactlyOnceWith('user-1');
    expect(pushMocks.requestNativePushPermission).not.toHaveBeenCalled();
    expect(pushMocks.subscribeToPushNotifications).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'notifications.push.activate' })).not.toBeInTheDocument();
  });

  it('does not enroll the previous or new account on a late native permission response', async () => {
    platformMock.isNativeApp.mockReturnValue(true);
    let resolve!: (permission: string) => void;
    pushMocks.requestNativePushPermission.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
    const { rerender } = render(<PushNotificationPrompt userId="user-1" enabled />);
    await waitForPrompt();
    expect(pushMocks.requestNativePushPermission).toHaveBeenCalledOnce();
    rerender(<PushNotificationPrompt userId="user-2" enabled />);
    await waitForPrompt();
    await act(async () => { resolve('granted'); });
    expect(pushMocks.subscribeToPushNotifications).not.toHaveBeenCalled();
    expect(pushMocks.requestNativePushPermission).toHaveBeenCalledOnce();
  });

  it('offers the account dialog as a retry after a failed granted registration', async () => {
    platformMock.isNativeApp.mockReturnValue(true);
    pushMocks.subscribeToPushNotifications.mockRejectedValueOnce(new Error('offline'));
    render(<PushNotificationPrompt userId="user-1" enabled />);
    await waitForPrompt();
    expect(screen.getByText('notifications.push.activationError')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'notifications.push.activate' })).toBeInTheDocument();
    expect(pushMocks.requestNativePushPermission).toHaveBeenCalledOnce();
  });

  it('does not prompt before sign-in or while a native platform is unsupported', async () => {
    platformMock.isNativeApp.mockReturnValue(true);
    const { rerender } = render(<PushNotificationPrompt userId={null} enabled={false} />);
    await waitForPrompt();
    rerender(<PushNotificationPrompt userId="user-1" enabled={false} />);
    await waitForPrompt();
    environmentMock.mockReturnValue('unsupported');
    rerender(<PushNotificationPrompt userId="user-1" enabled />);
    await waitForPrompt();
    expect(pushMocks.getNativePushPromptState).not.toHaveBeenCalled();
    expect(pushMocks.requestNativePushPermission).not.toHaveBeenCalled();
  });
});
