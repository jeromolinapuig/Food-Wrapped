import { authenticateAdmin, preflight, respond, storageOps } from '../_shared/moderationClient.ts';
import { accountDeletionEnabled, removeOwnedMedia, uuid, validateOwnedMedia } from '../_shared/mediaSafety.ts';

// Only an administrator processing an explicit, authenticated account request
// can use this endpoint. Never accept arbitrary Storage paths from a caller.
Deno.serve(async (request) => {
  const early = preflight(request);
  if (early) return early;
  const auth = await authenticateAdmin(request);
  if (!auth) return respond({ error: 'Administrator access required' }, 403);
  const { client, actor } = auth;
  let stage = 'validate_request';
  try {
    const body = await request.json();
    if (!uuid(body?.userId) || body.confirm !== 'VERIFIED_ACCOUNT_DELETION' || body.userId === actor)
      return respond({ error: 'Verified deletion confirmation required' }, 400);
    const target = body.userId;
    // Hosted acceptance testing is restricted to one explicitly configured
    // disposable account. Keep the global enable switch off until verified.
    if (!accountDeletionEnabled(target, Deno.env.get('ENABLE_VERIFIED_ACCOUNT_DELETION'), Deno.env.get('VERIFIED_ACCOUNT_DELETION_TEST_USER_ID')))
      return respond({ error: 'Manual account review required; automatic erasure not enabled for this account' }, 409);
    // Atomic database claim serializes shared-resource creation/transfer
    // and owner Storage uploads. Retrying an incomplete claim is safe;
    // a request alone never starts a lock.
    stage = 'claim_request';
    const { data: claimed, error: claimError } = await client.rpc('begin_account_erasure', {
      p_user: target, p_actor: actor,
    });
    if (claimError || claimed !== true)
      return respond({ error: 'Request requires manual review (identity, privileges or owned resources)' }, 409);

    stage = 'inventory';
    const ops = storageOps(client);
    const objects = await ops.inventory(target);
    validateOwnedMedia(objects, target); // no partial work on an unknown object
    stage = 'remove_and_verify';
    await removeOwnedMedia(objects, target, ops.remove, ops.exists);
    if ((await ops.inventory(target)).length) throw new Error('New or remaining objects require retry');

    stage = 'delete_identity';
    const { error: deleteError } = await client.auth.admin.deleteUser(target, false);
    if (deleteError) throw deleteError;
    // The audited FK cascades remove associated records, and retain communal
    // burger/restaurant records with null creator attribution.
    stage = 'verify_erasure';
    const { data: remaining, error: checkError } = await client.from('profiles').select('id').eq('id', target).maybeSingle();
    if (checkError || remaining || (await ops.inventory(target)).length) throw new Error('Account deletion not verified');
    return respond({ deleted: true });
  } catch {
    return respond({ error: 'Deletion incomplete; keep the request open and review manually', stage }, 409);
  }
});
