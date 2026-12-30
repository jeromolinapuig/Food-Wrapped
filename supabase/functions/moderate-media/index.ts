import { authenticateAdmin, preflight, respond, storageOps } from '../_shared/moderationClient.ts';
import { type MediaObject, ownedPath, publicPhotoPath, removeOwnedMedia, uuid, validateOwnedMedia } from '../_shared/mediaSafety.ts';

Deno.serve(async (request) => {
  const early = preflight(request);
  if (early) return early;
  const auth = await authenticateAdmin(request);
  if (!auth) return respond({ error: 'Administrator access required' }, 403);
  const { client, actor, origin } = auth;
  let stage = 'validate_target';
  try {
    const body = await request.json();
    if (!uuid(body?.id) || !['entry', 'avatar'].includes(body?.kind)) return respond({ error: 'Invalid moderation target' }, 400);
    const ops = storageOps(client);
    let owner: string;
    let avatarUrl: string | null = null;
    const objects: MediaObject[] = [];
    stage = 'hide_target';
    if (body.kind === 'entry') {
      // Hide first; the confirmed row contains the latest references and the
      // owner cannot edit it after the moderator's soft removal.
      const { data: row, error } = await client.from('entries')
        .update({ deleted_at: new Date().toISOString(), deleted_by: actor })
        .eq('id', body.id).select('user_id,photo_url,extra_photo_paths').single();
      if (error || !row) throw new Error('Post removal not confirmed');
      owner = row.user_id;
      if (row.photo_url) objects.push({ bucket_id: 'food-photos', object_name: publicPhotoPath(row.photo_url, origin, 'food-photos', owner) });
      for (const path of row.extra_photo_paths ?? []) objects.push({ bucket_id: 'entry-extra-photos', object_name: ownedPath(path, owner) });
    } else {
      const { data: row, error } = await client.from('profiles').select('id,avatar_url').eq('id', body.id).single();
      if (error || !row) throw new Error('Profile not found');
      owner = row.id;
      avatarUrl = row.avatar_url;
      if (avatarUrl) objects.push({ bucket_id: 'avatars', object_name: publicPhotoPath(avatarUrl, origin, 'avatars', owner) });
    }
    stage = 'verify_ownership';
    const safe = validateOwnedMedia(objects, owner);
    const inventory = await ops.inventory(owner);
    for (const item of safe) {
      const owned = inventory.some(o => o.bucket_id === item.bucket_id && o.object_name === item.object_name);
      if (!owned && await ops.exists(item.bucket_id, item.object_name)) throw new Error('Storage ownership not confirmed');
    }
    stage = 'record_tombstone';
    if (safe.length) {
      const { error } = await client.from('moderated_media').upsert(safe.map(item => ({
        ...item, owner_user_id: owner, moderated_by: actor,
      })), { onConflict: 'bucket_id,object_name', ignoreDuplicates: true });
      if (error) throw error;
    }
    stage = 'remove_and_verify';
    await removeOwnedMedia(safe, owner, ops.remove, ops.exists);
    stage = 'clear_avatar_reference';
    if (body.kind === 'avatar' && avatarUrl) {
      const { error } = await client.from('profiles').update({ avatar_url: null }).eq('id', owner).eq('avatar_url', avatarUrl);
      if (error) throw error;
    }
    return respond({ removed: true, objects: safe.length });
  } catch {
    // No original media, secret, personal data or path goes into logs/errors.
    return respond({ error: 'Removal incomplete; retry or review with support', stage }, 409);
  }
});
