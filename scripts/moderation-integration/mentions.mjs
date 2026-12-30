import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const status=JSON.parse(readFileSync(process.argv[2],'utf8'));
assert.match(status.API_URL,/^http:\/\/(127\.0\.0\.1|localhost):54321\/?$/);
const config={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const service=createClient(status.API_URL,status.SERVICE_ROLE_KEY,config);
const check=(r,label)=>{if(r.error) throw new Error(label+': '+r.error.message);return r.data;};
const make=async(username)=>{
  const email=randomUUID()+'@example.invalid',password='BW-test-'+randomUUID();
  const id=check(await service.auth.admin.createUser({email,password,email_confirm:true}),'create fake account').user.id;
  check(await service.from('profiles').insert({id,username}),'create profile');
  const client=createClient(status.API_URL,status.ANON_KEY,config);
  check(await client.auth.signInWithPassword({email,password}),'sign in');
  return {id,username,client};
};
const owner=await make('bw_owner'), actor=await make('bw_actor'), recipient=await make('bw_mention'), blocked=await make('bw_blocked'), spaced=await make('bw spaced');
const post=check(await service.from('entries').insert({user_id:owner.id}).select('id').single(),'post').id;
const otherPost=check(await service.from('entries').insert({user_id:owner.id}).select('id').single(),'other post').id;
const comment=async(account,entry,body,extra={})=>check(await account.client.from('entry_comments').insert({user_id:account.id,entry_id:entry,body,...extra}).select('id,mentions,reply_to_comment_id').single(),'comment');
const events=async(id)=>check(await service.from('notifications').select('id,user_id,type,comment_id,read_at').eq('comment_id',id),'events');
check(await service.from('user_blocks').insert({blocker_id:blocked.id,blocked_user_id:actor.id}),'block actor');
const c=await comment(actor,post,'@bw_mention @bw_mention @[bw spaced] @bw_blocked @bw_actor email@bw_owner', {mentions:[{userId:blocked.id,username:'fake',token:'fake'}]});
assert.deepEqual(c.mentions.map(m=>m.userId).sort(),[recipient.id,spaced.id].sort());
assert.deepEqual((await events(c.id)).map(n=>n.user_id+':'+n.type).sort(),[owner.id+':comment',recipient.id+':mention',spaced.id+':mention'].sort());
const parent=await comment(recipient,post,'Parent');
const response=await comment(actor,post,'@bw_mention @bw_owner thanks',{reply_to_comment_id:parent.id});
const responseEvents=await events(response.id);
assert.deepEqual(responseEvents.map(n=>n.user_id+':'+n.type).sort(),[owner.id+':mention',recipient.id+':reply'].sort());
const target=responseEvents.find(n=>n.user_id===recipient.id);
const webhook=async(notification,secret='disposable-test-only')=>{
  const response=await fetch(status.API_URL+'/functions/v1/send-push',{
    method:'POST',headers:{apikey:status.SERVICE_ROLE_KEY,authorization:'Bearer '+status.SERVICE_ROLE_KEY,'content-type':'application/json','x-webhook-secret':secret},
    body:JSON.stringify({type:'INSERT',table:'notifications',record:notification})
  });
  return {status:response.status,body:await response.json().catch(()=>({}))};
};
assert.equal((await webhook(target,'wrong')).status,401);
check(await service.from('notification_preferences').insert({user_id:recipient.id,mentions_enabled:false}),'opt out of mentions');
const disabled=await webhook(target);
assert.equal(disabled.status,200);
assert.equal(disabled.body.skipped,'preference_disabled');
const ownerEvent=responseEvents.find(n=>n.user_id===owner.id);
const noDevice=await webhook(ownerEvent);
assert.equal(noDevice.status,200);
assert.equal(noDevice.body.skipped,'no_subscriptions');
assert.equal(check(await service.rpc('can_deliver_comment_notification',{p_notification_id:target.id}),'push permission'),true);
assert.ok((await recipient.client.rpc('can_deliver_comment_notification',{p_notification_id:target.id})).error,'service-only RPC');
assert.equal(check(await actor.client.from('notifications').select('id').eq('id',target.id),'foreign inbox').length,0);
check(await recipient.client.from('notifications').update({read_at:new Date().toISOString()}).eq('id',target.id),'mark read');
assert.ok(check(await service.from('notifications').select('read_at').eq('id',target.id).single(),'persistent read').read_at);
assert.ok((await actor.client.from('entry_comments').insert({entry_id:otherPost,user_id:actor.id,body:'invalid',reply_to_comment_id:parent.id})).error,'cross-post reply rejected');
check(await service.from('user_blocks').insert({blocker_id:actor.id,blocked_user_id:recipient.id}),'block recipient');
assert.equal(check(await service.rpc('can_deliver_comment_notification',{p_notification_id:target.id}),'blocked push'),false);
assert.equal(check(await recipient.client.from('notifications').select('id').eq('id',target.id),'blocked inbox').length,0);
// The blocked event is rechecked even when the webhook was queued before a block.
const stale=await events(c.id);
const previouslyVisible=stale.find(n=>n.user_id===recipient.id);
const hiddenPush=await webhook(previouslyVisible);
assert.equal(hiddenPush.status,200);
assert.equal(hiddenPush.body.skipped,'comment_not_visible');
const blockedComment=await comment(actor,post,'@bw_mention');
assert.equal((await events(blockedComment.id)).some(n=>n.user_id===recipient.id),false);
check(await service.from('profiles').update({is_private:true}).eq('id',owner.id),'private owner');
check(await service.from('follows').insert([{follower_id:owner.id,following_id:actor.id},{follower_id:actor.id,following_id:owner.id}]),'mutual follow');
const privateComment=await comment(actor,post,'@[bw spaced]');
assert.equal((await events(privateComment.id)).some(n=>n.user_id===spaced.id),false);
check(await service.from('entry_comments').delete().eq('id',response.id),'delete comment');
assert.equal((await events(response.id)).length,0);
console.log('PASS exact mentions, replies, deduplication, read persistence, service-only delivery, bilateral blocks, private posts and deletion');
