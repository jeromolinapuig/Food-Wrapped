import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

// Deliberate fail-closed guard: this script must never use hosted credentials,
// even if someone passes a different status file or runs it manually.
const status = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const url = status.API_URL;
assert.ok(typeof url === 'string' && /^http:\/\/(127\.0\.0\.1|localhost):54321\/?$/.test(url), 'Disposable loopback Supabase required');
const anon = status.ANON_KEY, serviceKey = status.SERVICE_ROLE_KEY;
assert.ok(anon && serviceKey,'Local CLI must provide legacy test keys');
const config = {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const service = createClient(url,serviceKey,config);
const unique = randomUUID();
const check = (r,label) => {
  if(r.error) throw new Error(label + ': ' + (r.error.message ?? 'failed'));
  return r.data;
};
const create = async (label,admin=false) => {
  const email=label+'-'+unique+'@example.invalid',password='BW-test-'+randomUUID();
  const result=check(await service.auth.admin.createUser({email,password,email_confirm:true}),'create fake account');
  const id=result.user.id;
  check(await service.from('profiles').insert({id,is_admin:admin}),'create fake profile');
  const client=createClient(url,anon,config);
  check(await client.auth.signInWithPassword({email,password}),'sign in fake account');
  return {id,client,email,password};
};
const admin=await create('moderator',true), owner=await create('owner'), other=await create('viewer');
assert.equal(check(await owner.client.rpc('has_accepted_community_terms'),'initial terms'),false);
assert.equal(check(await owner.client.rpc('accept_community_terms',{p_version:'not-current'}),'invalid terms version'),false);
assert.equal(check(await owner.client.rpc('accept_community_terms',{p_version:'1'}),'record terms'),true);
assert.equal(check(await owner.client.rpc('has_accepted_community_terms'),'recorded terms'),true);
assert.equal(check(await other.client.rpc('has_accepted_community_terms'),'other user terms'),false);
console.log('PASS versioned consent and isolation via actual Auth session');
const device=randomUUID(), otherDevice=randomUUID(), pushToken='synthetic-'+randomUUID(), rotated='synthetic-'+randomUUID();
const registerArgs=(account,installation,token)=>({p_installation_id:installation,p_token:token,p_timezone:'Europe/Madrid',p_user_id:account.id});
check(await owner.client.rpc('register_android_push_subscription',registerArgs(owner,device,pushToken)),'register native token');
assert.equal(check(await owner.client.rpc('get_android_push_subscription',{p_installation_id:device}),'own device'),'fcm:'+pushToken);
assert.equal(check(await other.client.rpc('get_android_push_subscription',{p_installation_id:device}),'other device'),null);

assert.ok((await other.client.rpc('register_android_push_subscription',registerArgs(other,otherDevice,pushToken))).error,'cannot steal token from another account');
assert.ok((await other.client.rpc('register_android_push_subscription',registerArgs(owner,otherDevice,rotated))).error,'cannot register on behalf of another account');
check(await owner.client.rpc('register_android_push_subscription',registerArgs(owner,device,rotated)),'rotate token for same installation');
assert.equal(check(await owner.client.rpc('get_android_push_subscription',{p_installation_id:device}),'rotated token'),'fcm:'+rotated);
const rows=check(await service.from('push_subscriptions').select('endpoint').eq('user_id',owner.id),'device count');
assert.equal(rows.length,1);
assert.ok((await other.client.rpc('unregister_android_push_subscription',{p_installation_id:device,p_user_id:owner.id})).error,'cannot unregister another account');
check(await owner.client.rpc('unregister_android_push_subscription',{p_installation_id:device,p_user_id:owner.id}),'unregister native device');
assert.equal(check(await owner.client.rpc('get_android_push_subscription',{p_installation_id:device}),'removed subscriber'),null);
check(await owner.client.rpc('register_android_push_subscription',registerArgs(owner,device,rotated)),'register again to check deletion cascade');
console.log('PASS Android token rotation, account isolation and opt-out via actual local Auth');

const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=','base64'); // generated 1px test image
const upload=async(account,bucket,filename)=>{
  const path=account.id+'/'+filename;
  check(await account.client.storage.from(bucket).upload(path,bytes,{contentType:'image/png'}),'upload '+bucket);
  return path;
};
const invoke=async(account,name,body)=>{
  const session=check(await account.client.auth.getSession(),'session').session;
  const response=await fetch(url+'/functions/v1/'+name,{
    method:'POST',headers:{apikey:anon,authorization:'Bearer '+session.access_token,'content-type':'application/json'},
    body:JSON.stringify(body)
  });
  const result=await response.json().catch(()=>({}));
  return {status:response.status,body:result};
};
const expectOk=(r,key)=>assert.ok(r.status===200&&r.body[key]===true, 'Expected '+key+'; HTTP '+r.status+' '+JSON.stringify(r.body));
const media=await upload(owner,'food-photos','post.png');
const extra=await upload(owner,'entry-extra-photos','extra.png');
const avatar=await upload(owner,'avatars','profile.png');
const photoUrl=owner.client.storage.from('food-photos').getPublicUrl(media).data.publicUrl;
const avatarUrl=owner.client.storage.from('avatars').getPublicUrl(avatar).data.publicUrl;
check(await service.from('profiles').update({avatar_url:avatarUrl}).eq('id',owner.id),'set test avatar');
const post=check(await service.from('entries').insert({user_id:owner.id,photo_url:photoUrl,extra_photo_paths:[extra]}).select('id').single(),'seed post');
const comment=check(await other.client.from('entry_comments').insert({entry_id:post.id,user_id:other.id,body:'Synthetic comment'}).select('id').single(),'seed comment');
check(await owner.client.from('comment_reports').insert({comment_id:comment.id,reason:'child_safety'}),'submit comment report');
const hidden=check(await other.client.from('comment_reports').select('id'),'ordinary report read');
assert.equal(hidden.length,0);
const queue=check(await admin.client.from('comment_reports').select('id').eq('comment_id',comment.id).single(),'review queue');
assert.ok((await owner.client.rpc('moderate_comment_report',{p_report_id:queue.id,p_action:'remove'})).error,'ordinary removal rejected');
assert.equal(check(await admin.client.rpc('moderate_comment_report',{p_report_id:queue.id,p_action:'remove'}),'remove comment'),true);
assert.equal(check(await service.from('entry_comments').select('id').eq('id',comment.id),'check comment removal').length,0);
assert.equal((await invoke(other,'moderate-media',{kind:'entry',id:post.id})).status,403);
assert.equal((await fetch(photoUrl)).status,200,'original public photo served');
expectOk(await invoke(admin,'moderate-media',{kind:'entry',id:post.id}),'removed');
assert.equal(check(await owner.client.from('entries').select('id').eq('id',post.id),'check post hidden').length,0);
assert.ok([400,404].includes((await fetch(photoUrl+'?check='+randomUUID())).status),'removed public URL no longer served');
assert.ok((await owner.client.storage.from('entry-extra-photos').download(extra)).error,'private extra object is gone');
assert.ok((await owner.client.storage.from('food-photos').upload(media,bytes)).error,'moderated photo cannot be uploaded again');
expectOk(await invoke(admin,'moderate-media',{kind:'entry',id:post.id}),'removed'); // retry after physical removal
expectOk(await invoke(admin,'moderate-media',{kind:'avatar',id:owner.id}),'removed');
assert.equal(check(await service.from('profiles').select('avatar_url').eq('id',owner.id).single(),'check avatar').avatar_url,null);
assert.ok([400,404].includes((await fetch(avatarUrl+'?check='+randomUUID())).status),'avatar URL no longer served');
console.log('PASS real Auth, private reports, moderation authorization, media removal, tombstone and retry');

const remaining=await upload(owner,'food-photos','remaining.png');
const shared=check(await service.from('restaurants').insert({name:'Synthetic catalog',created_by:owner.id}).select('id').single(),'shared restaurant');
const burger=check(await service.from('burgers').insert({name:'Synthetic burger',restaurant_id:shared.id,created_by:owner.id}).select('id').single(),'shared burger');
const requestBody={userId:owner.id,confirm:'VERIFIED_ACCOUNT_DELETION'};
assert.equal((await invoke(admin,'fulfill-account-deletion',requestBody)).status,409,'missing request rejected');
check(await owner.client.from('account_deletion_requests').insert({user_id:owner.id}),'register request');
assert.ok((await other.client.from('account_deletion_requests').insert({user_id:owner.id})).error,'forged request rejected');
assert.equal(check(await other.client.from('account_deletion_requests').select('user_id'),'request privacy').length,0);
assert.equal((await invoke(other,'fulfill-account-deletion',requestBody)).status,403,'ordinary erasure rejected');
const group=check(await owner.client.from('groups').insert({name:'Synthetic group',owner_id:owner.id}).select('id').single(),'request alone does not freeze account');
assert.equal((await invoke(admin,'fulfill-account-deletion',requestBody)).status,409,'shared group prevents erasure');
assert.ok((await owner.client.storage.from('food-photos').download(remaining)).data,'no files removed on refusal');
check(await service.from('groups').delete().eq('id',group.id),'remove only disposable fixture group');
assert.equal(check(await service.rpc('begin_account_erasure',{p_user:owner.id,p_actor:admin.id}),'claim'),true);
assert.ok((await owner.client.storage.from('food-photos').upload(owner.id+'/race.png',bytes)).error,'new upload rejected while erasing');
assert.ok((await owner.client.from('groups').insert({name:'Synthetic race',owner_id:owner.id})).error,'new group rejected while erasing');
assert.ok((await owner.client.rpc('register_android_push_subscription',registerArgs(owner,otherDevice,pushToken))).error,'registration denied while erasing');
expectOk(await invoke(admin,'fulfill-account-deletion',requestBody),'deleted');
assert.equal(check(await service.from('push_subscriptions').select('id').eq('user_id',owner.id),'push token cascade').length,0);
assert.equal(check(await service.from('profiles').select('id').eq('id',owner.id),'profile gone').length,0);
assert.equal(check(await service.rpc('account_owned_media',{p_user_id:owner.id}),'storage inventory gone').length,0);
assert.ok((await service.auth.admin.getUserById(owner.id)).error,'Auth user gone');
assert.equal(check(await service.from('restaurants').select('created_by').eq('id',shared.id).single(),'restaurant preserved').created_by,null);
assert.equal(check(await service.from('burgers').select('created_by').eq('id',burger.id).single(),'burger preserved').created_by,null);
assert.ok((await owner.client.storage.from('food-photos').upload(owner.id+'/stale-token.png',bytes)).error,'stale token cannot upload');
console.log('PASS real account request, group guard, Storage deletion, Auth erasure and shared catalog preservation');
