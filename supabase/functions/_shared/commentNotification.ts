export type CommentEventType = 'like' | 'comment' | 'follow' | 'group_invite' | 'mention' | 'reply';

export function notificationTarget(notification: {
  type: CommentEventType;
  entry_id: string | null;
  actor_id: string | null;
  comment_id?: string | null;
}) {
  if (['like', 'comment', 'mention', 'reply'].includes(notification.type) && notification.entry_id) {
    return '/posts/' + encodeURIComponent(notification.entry_id)
      + ((notification.type === 'mention' || notification.type === 'reply') && notification.comment_id
        ? '?comment=' + encodeURIComponent(notification.comment_id) : '');
  }
  if (notification.type === 'follow' && notification.actor_id) return '/users/' + encodeURIComponent(notification.actor_id);
  return '/groups';
}
