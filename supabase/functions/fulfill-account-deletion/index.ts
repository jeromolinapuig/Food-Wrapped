import { authenticateAdmin, preflight, respond, storageOps } from '../_shared/moderationClient.ts';
import { removeOwnedMedia, uuid, validateOwnedMedia } from '../_shared/mediaSafety.ts';

// Only an administrator processing an explicit, authenticated account request
// can use this endpoint. Never accept arbitrary Storage paths from a caller.
Deno.serve(async (request) => {
  const early = preflight(request);
  if (early) return early;
  const auth = await authenticateAdmin(request);
  if (!auth) return respond({ error: 'Administrator access required' }, 403);
  // Enable only after end-to-end testing and a database guard against
  // concurrent creation of shared resources during account erasure.
  if (Deno.env.get('ENABLE_VERIFIED_ACCOUNT_DELETION') !== 'true')
    return respond({ error: 'Manual account review required; automatic erasure not enabled' }, 409);
  const { client, actor } = auth;
  try {
    const body = await request.json();
    if (!uuid(body?.userId) || body.confirm !== 'VERIFIED_ACCOUNT_DELETION' || body.userId === actor)
      return respond({ error: 'Verified deletion confirmation required' }, 400);
    const target = body.userId;
    const { data: pending, error: requestError } = await client.from('account_deletion_requests')
      .select('user_id').eq('user_id', target).maybeSingle();
    if (requestError || !pending) return respond({ error: 'No verified account request' }, 409);
    const { data: profile, error: profileError } = await client.from('profiles').select('is_admin').eq('id', target).single();
    if (profileError || !profile || profile.is_admin) return respond({ error: 'Administrator account requires manual processing' }, 409);
    const { count: ownedGroups, error: groupsError } = await client.from('groups').select('id', { count: 'exact', head: true }).eq('owner_id', target);
    if (groupsError || ownedGroups !== 0) return respond({ error: 'Resolve owned groups manually before deletion' }, 409);
    const { count: campaigns, error: campaignsError } = await client.from('admin_notification_campaigns').select('id', { count: 'exact', head: true }).eq('created_by', target);
    if (campaignsError || campaigns !== 0) return respond({ error: 'Account requires manual processing' }, 409);

    const ops = storageOps(client);
    const objects = await ops.inventory(target);
    validateOwnedMedia(objects, target); // no partial work on an unknown object
    await removeOwnedMedia(objects, target, ops.remove, ops.exists);
    if ((await ops.inventory(target)).length) throw new Error('New or remaining objects require retry');

    const { error: deleteError } = await client.auth.admin.deleteUser(target, false);
    if (deleteError) throw deleteError;
    // The audited FK cascades remove associated records, and retain communal
    // burger/restaurant records with null creator attribution.
    const { data: remaining, error: checkError } = await client.from('profiles').select('id').eq('id', target).maybeSingle();
    if (checkError || remaining || (await ops.inventory(target)).length) throw new Error('Account deletion not verified');
    return respond({ deleted: true });
  } catch {
    return respond({ error: 'Deletion incomplete; keep the request open and review manually' }, 409);
  }
});
