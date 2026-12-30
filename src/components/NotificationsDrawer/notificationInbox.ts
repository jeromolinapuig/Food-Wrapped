export type NotificationType = 'like' | 'comment' | 'follow' | 'group_invite' | 'mention' | 'reply';
export type NotificationRow = {
  id: string;
  type: NotificationType;
  actor_id: string | null;
  entry_id: string | null;
  group_id: string | null;
  invitation_id: string | null;
  comment_id: string | null;
  created_at: string | null;
  read_at: string | null;
};
export type NotificationProfile = { id: string; username: string | null; display_name: string | null };
export type InboxSnapshot = {
  rows: NotificationRow[];
  profiles: Record<string, NotificationProfile>;
  groups: Record<string, string | null>;
  pendingReadIds: string[];
};
export type NotificationItem = {
  id: string;
  type: NotificationType;
  entryId: string | null;
  commentId: string | null;
  groupId: string | null;
  actorIds: string[];
  rowIds: string[];
  createdAt: string | null;
  unread: boolean;
};

export const MAX_NOTIFICATION_ROWS = 200;

// Only count notifications we can actually render and navigate to.
const displayable = (row: NotificationRow): boolean => {
  if (!row.id || !row.actor_id) return false;
  switch (row.type) {
    case 'like': case 'comment': case 'mention': case 'reply': return Boolean(row.entry_id);
    case 'follow': return true;
    case 'group_invite': return Boolean(row.group_id);
    default: return false;
  }
};

export function unreadIds(snapshot: InboxSnapshot): string[] {
  const pending = new Set(snapshot.pendingReadIds);
  return snapshot.rows.filter(row => displayable(row) && !row.read_at && !pending.has(row.id)).map(row => row.id);
}

export function groupNotifications(snapshot: InboxSnapshot): NotificationItem[] {
  const unread = new Set(unreadIds(snapshot));
  const grouped = new Map<string, NotificationItem>();
  for (const row of snapshot.rows) {
    if (!displayable(row) || !row.actor_id) continue;
    // Keep individual mentions and replies linked to the exact comment.
    const id = row.type === 'like' || row.type === 'comment' ? row.type + '-' + row.entry_id : row.id;
    const existing = grouped.get(id);
    if (existing) {
      if (!existing.actorIds.includes(row.actor_id)) existing.actorIds.push(row.actor_id);
      existing.rowIds.push(row.id);
      existing.unread ||= unread.has(row.id);
    } else {
      grouped.set(id, {
        id, type: row.type, entryId: row.entry_id, commentId: row.comment_id,
        groupId: row.group_id, actorIds: [row.actor_id], rowIds: [row.id],
        createdAt: row.created_at, unread: unread.has(row.id),
      });
    }
  }
  return [...grouped.values()];
}

export function formatNotificationDate(value: string | null, locale: string, now = new Date()): string {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const day = sameDay(date, now) ? 0 : sameDay(date, yesterday) ? -1 : null;
  try {
    if (day !== null) {
      const label = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(day, 'day');
      const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(date);
      return label.charAt(0).toLocaleUpperCase(locale) + label.slice(1) + ', ' + time;
    }
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric', month: 'short', ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
      hour: '2-digit', minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}
