import { useCallback, useEffect, useRef, useState } from 'react';
import { useNativeCache } from '../../context/NativeCacheContext';
import { supabase } from '../../lib/supabaseClient';
import { NOTIFICATION_INBOX_ACTIVITY_EVENT, NOTIFICATION_INBOX_REFRESH_EVENT } from '../../lib/notificationEvents';
import { USER_BLOCKS_CHANGED } from '../../lib/userBlockEvents';
import { MAX_NOTIFICATION_ROWS, unreadIds, type InboxSnapshot, type NotificationRow, type NotificationProfile } from './notificationInbox';

const validSnapshot = (value: InboxSnapshot | null): value is InboxSnapshot =>
  Boolean(value && Array.isArray(value.rows) && Array.isArray(value.pendingReadIds) && value.profiles && value.groups);

export function useNotificationInbox(userId: string, open: boolean) {
  const availableCache = useNativeCache();
  const cache = availableCache?.accountId === userId ? availableCache : null;
  const [view, setView] = useState<{ snapshot: InboxSnapshot | null; verified: boolean }>(() => {
    const cached = cache?.readNotifications<InboxSnapshot>() ?? null;
    return { snapshot: validSnapshot(cached) ? cached : null, verified: false };
  });
  const { snapshot, verified } = view;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [highlighted, setHighlighted] = useState<Set<string>>(() => new Set());
  const current = useRef(snapshot);
  const openRef = useRef(open);
  const suspended = useRef(false);
  const epoch = useRef(0);
  const running = useRef(false);
  const queued = useRef(false);

  const publish = useCallback((next: InboxSnapshot | null, confirmed?: boolean) => {
    current.current = next;
    setView(previous => ({ snapshot: next, verified: confirmed ?? (next !== null && previous.verified) }));
    if (next) cache?.writeNotifications(next);
    else cache?.clearNotifications();
  }, [cache]);

  const markDisplayed = useCallback(() => {
    if (suspended.current || !openRef.current || !current.current) return;
    const ids = unreadIds(current.current);
    if (!ids.length) return;
    setHighlighted(previous => new Set([...previous, ...ids]));
    publish({
      ...current.current,
      pendingReadIds: [...new Set([...current.current.pendingReadIds, ...ids])],
    });
  }, [publish]);

  const flushReads = useCallback(async (version: number) => {
    const ids = current.current?.pendingReadIds ?? [];
    if (!ids.length) return;
    const at = new Date().toISOString();
    try {
      const { error: updateError } = await supabase.from('notifications')
        .update({ read_at: at }).eq('user_id', userId).in('id', ids).is('read_at', null);
      if (epoch.current !== version || updateError || !current.current) return;
    } catch {
      // Keep pending read IDs for the next retry without preventing inbox loads.
      return;
    }
    const seen = new Set(ids);
    publish({
      ...current.current,
      pendingReadIds: current.current.pendingReadIds.filter(id => !seen.has(id)),
      rows: current.current.rows.map(row => seen.has(row.id) && !row.read_at ? { ...row, read_at: at } : row),
    });
  }, [publish, userId]);

  const refresh = useCallback(async () => {
    if (suspended.current) return;
    if (running.current) { queued.current = true; return; }
    running.current = true;
    const version = epoch.current;
    try {
      do {
        queued.current = false;
        setLoading(true);
        setError(false);
        try {
          await flushReads(version);
          if (epoch.current !== version) return;
          const { data, error: loadError } = await supabase.from('notifications')
            .select('id,type,actor_id,entry_id,group_id,invitation_id,comment_id,created_at,read_at')
            .eq('user_id', userId).order('created_at', { ascending: false }).limit(MAX_NOTIFICATION_ROWS);
          if (loadError) throw loadError;
          if (epoch.current !== version) return;
          const rows = (data ?? []) as NotificationRow[];
          const actorIds = [...new Set(rows.flatMap(row => row.actor_id ? [row.actor_id] : []))];
          const groupIds = [...new Set(rows.flatMap(row => row.group_id ? [row.group_id] : []))];
          const [profileResult, groupResult] = await Promise.allSettled([
            actorIds.length ? supabase.from('profiles').select('id,username,display_name').in('id', actorIds) : Promise.resolve({ data: [], error: null }),
            groupIds.length ? supabase.from('groups').select('id,name').in('id', groupIds) : Promise.resolve({ data: [], error: null }),
          ]);
          if (epoch.current !== version) return;
          // A temporary name/group lookup failure must not hide an otherwise
          // visible mention or reply. The UI can render the localized fallback.
          const profiles = profileResult.status === 'fulfilled' && !profileResult.value.error ? profileResult.value.data : [];
          const groups = groupResult.status === 'fulfilled' && !groupResult.value.error ? groupResult.value.data : [];
          const pending = new Set(current.current?.pendingReadIds ?? []);
          const confirmed = new Set(rows.filter(row => row.read_at).map(row => row.id));
          publish({
            rows,
            profiles: Object.fromEntries(((profiles ?? []) as NotificationProfile[]).map(profile => [profile.id, profile])),
            groups: Object.fromEntries(((groups ?? []) as { id: string; name: string | null }[]).map(group => [group.id, group.name])),
            pendingReadIds: [...pending].filter(id => !confirmed.has(id)).slice(-MAX_NOTIFICATION_ROWS),
          }, true);
          markDisplayed();
          await flushReads(version);
        } catch {
          if (epoch.current === version) {
            setError(true);
            // The account's cached inbox remains available offline. Queue only
            // displayed entries when the server could not be reached.
            markDisplayed();
          }
        } finally {
          if (epoch.current === version) setLoading(false);
        }
      } while (epoch.current === version && queued.current);
    } finally {
      if (epoch.current === version) running.current = false;
    }
  }, [flushReads, markDisplayed, publish, userId]);

  useEffect(() => {
    epoch.current += 1;
    const activityChanged = (active: boolean) => {
      suspended.current = !active;
      if (active) {
        void refresh();
      } else {
        // On the next foreground entry, recheck instead of showing an old dot.
        epoch.current += 1;
        running.current = false;
        queued.current = false;
        setView(previous => ({ ...previous, verified: false }));
        setHighlighted(new Set());
      }
    };
    const visibilityChanged = () => activityChanged(document.visibilityState === 'visible');
    const nativeActivity = (event: Event) => activityChanged((event as CustomEvent<boolean>).detail === true);
    const focus = () => { if (document.visibilityState === 'visible') activityChanged(true); };
    const online = () => void refresh();
    // Discard potentially blocked content immediately rather than serving it offline.
    const blocksChanged = () => {
      epoch.current += 1;
      running.current = false;
      queued.current = false;
      publish(null);
      setHighlighted(new Set());
      void refresh();
    };
    void refresh();
    const channel = supabase.channel('notification-inbox-' + userId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + userId }, () => void refresh())
      .subscribe(status => { if (status === 'SUBSCRIBED') void refresh(); });
    document.addEventListener('visibilitychange', visibilityChanged);
    window.addEventListener('focus', focus);
    window.addEventListener(NOTIFICATION_INBOX_ACTIVITY_EVENT, nativeActivity);
    window.addEventListener('online', online);
    window.addEventListener(NOTIFICATION_INBOX_REFRESH_EVENT, online);
    window.addEventListener(USER_BLOCKS_CHANGED, blocksChanged);
    return () => {
      epoch.current += 1;
      running.current = false;
      queued.current = false;
      void supabase.removeChannel(channel);
      document.removeEventListener('visibilitychange', visibilityChanged);
      window.removeEventListener('focus', focus);
      window.removeEventListener(NOTIFICATION_INBOX_ACTIVITY_EVENT, nativeActivity);
      window.removeEventListener('online', online);
      window.removeEventListener(NOTIFICATION_INBOX_REFRESH_EVENT, online);
      window.removeEventListener(USER_BLOCKS_CHANGED, blocksChanged);
    };
  }, [publish, refresh, userId]);

  useEffect(() => {
    openRef.current = open;
    if (open) {
      // A stale cache may contain notifications read on another device. Render
      // the list immediately, but wait for the fresh query (or an offline error)
      // before highlighting/marking them as read.
      void refresh();
    } else setHighlighted(new Set());
  }, [open, refresh]);

  return { snapshot, verified, highlighted, loading, error, refresh };
}
