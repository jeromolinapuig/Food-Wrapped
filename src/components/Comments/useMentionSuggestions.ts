import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { mentionToken } from './mentions';

export type MentionSuggestion = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
};

export function useMentionSuggestions(query: string | null, viewerId: string | null) {
  const [results, setResults] = useState<{ query: string; viewerId: string; users: MentionSuggestion[] } | null>(null);
  useEffect(() => {
    if (query === null || !viewerId) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const prefix = query.replace(/[\\%_]/g, '\\$&');
        const { data, error } = await supabase.from('profiles')
          .select('id,username,display_name,avatar_url')
          .not('username', 'is', null).neq('id', viewerId)
          .ilike('username', prefix + '%').order('username').limit(8);
        if (!cancelled) setResults({
          query, viewerId, users: error ? [] : ((data ?? []) as MentionSuggestion[]).filter(user => mentionToken(user.username)),
        });
      } catch {
        if (!cancelled) setResults({ query, viewerId, users: [] });
      }
    }, 180);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query, viewerId]);
  return results?.query === query && results?.viewerId === viewerId ? results.users : [];
}
