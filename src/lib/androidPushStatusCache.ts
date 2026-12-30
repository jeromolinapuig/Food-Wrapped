// Only cache the last verified status, never the FCM token or any credential.
// A cache hit is scoped to the signed-in user and the current installation.
export const ANDROID_PUSH_INSTALLATION_KEY = 'bw-android-push-installation';
const STATUS_KEY = 'bw-android-push-status';

export type DevicePushStatus = {
  subscribed: boolean;
  permission: NotificationPermission;
};

export function readAndroidPushStatusCache(userId: string): DevicePushStatus | null {
  try {
    const installationId = window.localStorage.getItem(ANDROID_PUSH_INSTALLATION_KEY);
    if (!installationId) return null;
    const raw = window.localStorage.getItem(STATUS_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw);
    if (cached?.userId !== userId || cached.installationId !== installationId ||
        typeof cached.subscribed !== 'boolean' ||
        !['default', 'granted', 'denied'].includes(cached.permission)) return null;
    return { subscribed: cached.subscribed, permission: cached.permission };
  } catch {
    return null;
  }
}

export function writeAndroidPushStatusCache(userId: string, status: DevicePushStatus): void {
  try {
    const installationId = window.localStorage.getItem(ANDROID_PUSH_INSTALLATION_KEY);
    if (installationId) {
      window.localStorage.setItem(STATUS_KEY, JSON.stringify({
        userId, installationId, subscribed: status.subscribed, permission: status.permission,
      }));
    }
  } catch {
    // The verified status is still usable in memory if storage is unavailable.
  }
}

export function clearAndroidPushStatusCache(): void {
  try {
    window.localStorage.removeItem(STATUS_KEY);
  } catch {
    // Storage access is best-effort; status is checked before toggling.
  }
}
