import { LoadingSpinner } from '../common/LoadingSpinner';
import { useEffect, useMemo } from 'react';
import { AlternateEmail, ChatBubbleOutline, Favorite, GroupAdd, Notifications, PersonAdd } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { lockBodyScroll } from '../../utils/scrollLock';
import { formatNotificationDate, groupNotifications, type NotificationItem } from './notificationInbox';
import { useNotificationInbox } from './useNotificationInbox';
import '../../styles/shared.css';
import './NotificationsDrawer.css';

type NotificationsDrawerProps = {
  open: boolean;
  currentUserId: string;
  onClose: () => void;
  onOpenEntry: (entryId: string, commentId?: string) => void;
  onOpenProfile: (userId: string) => void;
  onOpenInvites: () => void;
  onCountChange?: (count: number) => void;
  onLatestChange?: (latest: string | null) => void;
  onUnreadChange?: (unread: boolean) => void;
};

export function NotificationsDrawer(props: Readonly<NotificationsDrawerProps>) {
  return <NotificationsDrawerForUser key={props.currentUserId} {...props} />;
}

function NotificationsDrawerForUser({
  open, currentUserId, onClose, onOpenEntry, onOpenProfile, onOpenInvites,
  onCountChange, onLatestChange, onUnreadChange,
}: Readonly<NotificationsDrawerProps>) {
  const { t, i18n } = useTranslation();
  const { snapshot, verified, highlighted, loading, error, refresh } = useNotificationInbox(currentUserId, open);
  const items = useMemo(() => snapshot ? groupNotifications(snapshot) : [], [snapshot]);
  const hasUnread = !open && verified && items.some(item => item.unread);
  useEffect(() => { if (open) return lockBodyScroll(); }, [open]);
  useEffect(() => { onUnreadChange?.(hasUnread); }, [hasUnread, onUnreadChange, snapshot]);
  useEffect(() => { onCountChange?.(items.length); onLatestChange?.(items[0]?.createdAt ?? null); }, [items, onCountChange, onLatestChange]);

  const formatHandle = (userId: string) => {
    const profile = snapshot?.profiles[userId];
    return profile?.username ?? profile?.display_name ?? t('notifications.someone');
  };
  const messageFor = (item: NotificationItem) => {
    const name = formatHandle(item.actorIds[0]);
    const total = item.actorIds.length;
    if (item.type === 'like' || item.type === 'comment') {
      const prefix = item.type === 'like' ? 'liked' : 'commented';
      return t('notifications.' + prefix + (total === 1 ? 'Single' : total <= 5 ? 'Plural' : 'Many'), { name, count: total - 1 });
    }
    if (item.type === 'follow') return t('notifications.followed', { name });
    if (item.type === 'mention') return t('notifications.mentioned', { name });
    if (item.type === 'reply') return t('notifications.replied', { name });
    return t('notifications.invited', { inviter: name, group: snapshot?.groups[item.groupId ?? ''] ?? t('notifications.yourGroup') });
  };
  const iconFor = (item: NotificationItem) => {
    const props = { fontSize: 'small' as const };
    if (item.type === 'like') return <Favorite {...props} />;
    if (item.type === 'follow') return <PersonAdd {...props} />;
    if (item.type === 'group_invite') return <GroupAdd {...props} />;
    if (item.type === 'mention' || item.type === 'reply') return <AlternateEmail {...props} />;
    return <ChatBubbleOutline {...props} />;
  };
  const openItem = (item: NotificationItem) => {
    if (item.type === 'follow') onOpenProfile(item.actorIds[0]);
    else if (item.type === 'group_invite') onOpenInvites();
    else if (item.entryId) {
      if (item.commentId && (item.type === 'mention' || item.type === 'reply')) onOpenEntry(item.entryId, item.commentId);
      else onOpenEntry(item.entryId);
    }
    onClose();
  };

  if (!open) return null;
  return (
    <div className="bw-notify-backdrop" onClick={onClose}>
      <aside className="bw-notify-drawer" role="dialog" aria-modal="true" tabIndex={-1} aria-label={t('notifications.title')} onClick={e => e.stopPropagation()}>
        <div className="bw-notify-header">
          <div className="bw-notify-title"><Notifications fontSize="small" />{t('notifications.title')}</div>
          <button type="button" className="bw-icon-button" onClick={onClose} aria-label={t('common.close')}>✕</button>
        </div>
        <div className="bw-notify-body" aria-busy={loading}>
          {loading && !snapshot && <LoadingSpinner label={t('notifications.loading')} />}
          {error && <div className="bw-notify-status" role="status">
            <span>{t(snapshot ? 'notifications.cachedError' : 'notifications.loadError')}</span>
            <button type="button" className="bw-btn bw-btn-ghost" onClick={() => void refresh()}>{t('notifications.retry')}</button>
          </div>}
          {!loading && !error && !items.length && <p className="bw-helper">{t('notifications.noNotifications')}</p>}
          {!!items.length && <div className="bw-notify-list">
            {items.map(item => {
              const isNew = (verified && item.unread) || item.rowIds.some(id => highlighted.has(id));
              const date = formatNotificationDate(item.createdAt, i18n?.resolvedLanguage ?? i18n?.language ?? 'en');
              return <button key={item.id} type="button" className={'bw-notify-item' + (isNew ? ' is-unread' : '')} onClick={() => openItem(item)}>
                <span className={'bw-notify-icon bw-notify-' + (item.type === 'group_invite' ? 'invite' : item.type)}>{iconFor(item)}</span>
                <span className="bw-notify-content">
                  <span className="bw-notify-text">{messageFor(item)}</span>
                  {date && <time className="bw-notify-date" dateTime={item.createdAt ?? undefined}>{date}</time>}
                </span>
                {isNew && <span className="bw-notify-new-dot" aria-label={t('notifications.unread')} />}
              </button>;
            })}
          </div>}
        </div>
      </aside>
    </div>
  );
}
