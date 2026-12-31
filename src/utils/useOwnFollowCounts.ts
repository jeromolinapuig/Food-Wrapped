import { useCallback, useRef, useState } from 'react';
import { parseFollowCounts, type FollowCounts } from '../lib/followCounts';
import type { NativeCache } from '../lib/nativeCache';

type CountsState = { [K in keyof FollowCounts]: number | null };
const emptyCounts = (): CountsState => ({ followers: null, following: null });
const cacheKey = (accountId: string) => 'bw-profile-follow-counts-' + accountId;

/** Only use for the signed-in account; never persist another user's relationships. */
export function useOwnFollowCounts(accountId: string | null, nativeCache: NativeCache | null) {
  const [counts, setCounts] = useState<CountsState>(() => {
    if (!accountId) return emptyCounts();
    if (nativeCache) return nativeCache.readFollowCounts() ?? emptyCounts();
    try {
      return parseFollowCounts(JSON.parse(sessionStorage.getItem(cacheKey(accountId)) ?? 'null')) ?? emptyCounts();
    } catch { return emptyCounts(); }
  });
  const latest = useRef(counts);
  const updateCounts = useCallback((update: (previous: CountsState) => CountsState) => {
    if (!accountId) return;
    const next = update(latest.current);
    latest.current = next;
    setCounts(next);
    const complete = parseFollowCounts(next);
    if (!complete) return;
    if (nativeCache) nativeCache.writeFollowCounts(complete);
    else {
      try { sessionStorage.setItem(cacheKey(accountId), JSON.stringify(complete)); }
      catch { /* optional cache */ }
    }
  }, [accountId, nativeCache]);

  return [counts, updateCounts] as const;
}
