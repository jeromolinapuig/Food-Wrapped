import { useCallback, useEffect, useRef, useState } from 'react';
import { useNativeCache } from '../../context/NativeCacheContext';
import { supabase } from '../../lib/supabaseClient';
import { USER_BLOCKS_CHANGED } from '../../lib/userBlockEvents';
import { MAX_NOTIFICATION_ROWS, unreadIds, type InboxSnapshot, type NotificationRow, type NotificationProfile } from './notificationInbox';

const validSnapshot = (value: InboxSnapshot | null): value is InboxSnapshot =>
  Boolean(value && Array.isArray(value.rows) && Array.isArray(value.pendingReadIds) && value.profiles && value.groups);

export function useNotificationInbox(userId: string, open: boolean) {
  const availableCache = useNativeCache();
  const cache = availableCache?.accountId === userId ? availableCache : null;
  const [snapshot, setSnapshot] = useState<InboxSnapshot | null>(() => {
    const cached = cache?.readNotifications<InboxSnapshot>() ?? null;
    return validSnapshot(cached) ? cached : null;
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [highlighted, setHighlighted] = useState<Set<string>>(() => new Set());
  const current = useRef(snapshot);
  const openRef = useRef(open);
  const epoch = useRef(0);
  const running = useRef(false);
  const queued = useRef(false);

  const publish = useCallback((next: InboxSnapshot | null) => {
    current.current = next;
    setSnapshot(next);
    if (next) cache?.writeNotifications(next);
    else cache?.clearNotifications();
  }, [cache]);

  const markDisplayed = useCallback(() => {
    if (!openRef.current || !current.current) return;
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
    const { error: updateError } = await supabase.from('notifications')
      .update({ read_at: at }).eq('user_id', userId).in('id', ids).is('read_at', null);
    if (epoch.current !== version || updateError || !current.current) return;
    const seen = new Set(ids);
    publish({
      ...current.current,
      pendingReadIds: current.current.pendingReadIds.filter(id => !seen.has(id)),
      rows: current.current.rows.map(row => seen.has(row.id) && !row.read_at ? { ...row, read_at: at } : row),
    });
  }, [publish, userId]);

  const refresh = useCallback(async () => {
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
          const [profiles, groups] = await Promise.all([
            actorIds.length ? supabase.from('profiles').select('id,username,display_name').in('id', actorIds) : Promise.resolve({ data: [], error: null }),
            groupIds.length ? supabase.from('groups').select('id,name').in('id', groupIds) : Promise.resolve({ data: [], error: null }),
          ]);
          if (epoch.current !== version) return;
          if (profiles.error || groups.error) throw profiles.error ?? groups.error;
          const pending = new Set(current.current?.pendingReadIds ?? []);
          const confirmed = new Set(rows.filter(row => row.read_at).map(row => row.id));
          publish({
            rows,
            profiles: Object.fromEntries(((profiles.data ?? []) as NotificationProfile[]).map(profile => [profile.id, profile])),
            groups: Object.fromEntries(((groups.data ?? []) as { id: string; name: string | null }[]).map(group => [group.id, group.name])),
            pendingReadIds: [...pending].filter(id => !confirmed.has(id)).slice(-MAX_NOTIFICATION_ROWS),
          });
          markDisplayed();
          await flushReads(version);
        } catch {
          if (epoch.current === version) setError(true);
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
    const resume = () => { if (document.visibilityState === 'visible') void refresh(); };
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
      .subscribe();
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('focus', resume);
    window.addEventListener('online', online);
    window.addEventListener(USER_BLOCKS_CHANGED, blocksChanged);
    return () => {
      epoch.current += 1;
      running.current = false;
      queued.current = false;
      void supabase.removeChannel(channel);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', online);
      window.removeEventListener(USER_BLOCKS_CHANGED, blocksChanged);
    };
  }, [publish, refresh, userId]);

  useEffect(() => {
    openRef.current = open;
    if (open) {
      markDisplayed();
      void refresh();
    } else setHighlighted(new Set());
  }, [markDisplayed, open, refresh]);

  return { snapshot, highlighted, loading, error, refresh };
}
