import { createClient } from 'npm:@supabase/supabase-js@2.89.0';
import type { Bucket, MediaObject } from './mediaSafety.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
export const respond = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: corsHeaders });

export async function authenticateAdmin(request: Request) {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!url || !key || !token) return null;
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const auth = await client.auth.getUser(token);
  const actor = auth.data.user?.id;
  if (auth.error || !actor) return null;
  const { data, error } = await client.from('profiles').select('is_admin').eq('id', actor).single();
  if (error || data?.is_admin !== true) return null;
  return { client, actor, origin: Deno.env.get('BW_PUBLIC_STORAGE_ORIGIN') ?? url };
}

export function storageOps(client: NonNullable<Awaited<ReturnType<typeof authenticateAdmin>>>['client']) {
  return {
    inventory: async (id: string): Promise<MediaObject[]> => {
      // Page through RPC results rather than assuming PostgREST returns all rows.
      const objects: MediaObject[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await client.rpc('account_owned_media', { p_user_id: id }).range(offset, offset + 499);
        if (error) throw error;
        objects.push(...(data ?? []) as MediaObject[]);
        if (!data || data.length < 500) return objects;
      }
    },
    remove: async (bucket: Bucket, names: string[]) => {
      const { error } = await client.storage.from(bucket).remove(names);
      if (error) throw error;
    },
    exists: async (bucket: Bucket, name: string): Promise<boolean> => {
      // Storage HEAD may report absence as HTTP 400 or 404 depending on
      // the gateway. A successful listing of the exact parent folder is
      // unambiguous: match the entire filename, not a fuzzy search hit.
      const lastSlash = name.lastIndexOf('/');
      const prefix = name.slice(0, lastSlash);
      const filename = name.slice(lastSlash + 1);
      for (let offset = 0; ; offset += 100) {
        const { data, error } = await client.storage.from(bucket).list(prefix, {
          search: filename, limit: 100, offset, sortBy: { column: 'name', order: 'asc' },
        });
        if (error || !Array.isArray(data)) throw new Error('Storage listing unavailable');
        if (data.some(item => item.name === filename)) return true;
        if (data.length < 100) return false;
      }
    },
  };
}

export const preflight = (request: Request): Response | null =>
  request.method === 'OPTIONS' ? new Response('ok', { headers: corsHeaders }) :
    request.method !== 'POST' ? respond({ error: 'Method not allowed' }, 405) : null;
