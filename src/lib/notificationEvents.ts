// A native event is only a wake-up signal. The inbox always obtains its
// authenticated rows (and unread state) directly from Supabase.
export const NOTIFICATION_INBOX_REFRESH_EVENT = 'bw-notification-inbox-refresh';
export function notifyInboxRefresh() {
  window.dispatchEvent(new Event(NOTIFICATION_INBOX_REFRESH_EVENT));
}

export const NOTIFICATION_INBOX_ACTIVITY_EVENT = 'bw-notification-inbox-activity';
export function notifyInboxActivity(isActive: boolean) {
  window.dispatchEvent(new CustomEvent<boolean>(NOTIFICATION_INBOX_ACTIVITY_EVENT, { detail: isActive }));
}
