import { createClient } from '@supabase/supabase-js';
import { nativeAuthEnabled } from './platform';
import { createSocialViewFetch } from './socialView';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: { fetch: createSocialViewFetch(supabaseUrl) },
  ...(nativeAuthEnabled() ? { auth: { flowType: 'pkce', detectSessionInUrl: false } } : {}),
});
