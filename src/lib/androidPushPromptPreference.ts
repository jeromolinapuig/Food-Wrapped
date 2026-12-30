// Android permission belongs to the installation; opting into account
// notifications belongs to the signed-in user on that installation.
const SYSTEM_PROMPT_KEY = 'bw-android-push-system-prompt-attempted';
const accountPromptKey = (userId: string) => `bw-android-push-account-prompt-dismissed:${userId}`;

// Claim the automatic OS request before invoking the native plugin. If local
// storage is unavailable, leave permission requests to explicit user actions.
export function claimAndroidSystemPrompt(): boolean {
  try {
    if (window.localStorage.getItem(SYSTEM_PROMPT_KEY) === '1') return false;
    window.localStorage.setItem(SYSTEM_PROMPT_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

export function isAndroidAccountPromptDismissed(userId: string): boolean {
  try {
    return window.localStorage.getItem(accountPromptKey(userId)) === '1';
  } catch {
    return true;
  }
}

export function setAndroidAccountPromptDismissed(userId: string, dismissed: boolean) {
  try {
    if (dismissed) window.localStorage.setItem(accountPromptKey(userId), '1');
    else window.localStorage.removeItem(accountPromptKey(userId));
  } catch {
    // An unavailable local preference must not undo the actual subscription.
  }
}
