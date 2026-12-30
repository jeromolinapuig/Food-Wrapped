import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPairSync } from 'node:crypto';
import { localizedNotificationBody } from '../supabase/functions/_shared/notificationMessages.ts';
import { sendFirebasePush, isFirebaseEndpoint } from '../supabase/functions/_shared/firebasePush.ts';

test('Firebase delivery uses OAuth HTTP v1 and distinguishes expired tokens from provider errors', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const account = JSON.stringify({ project_id: 'synthetic-firebase-project', client_email: 'test@example.invalid',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
  globalThis.Deno = { env: { get: key => key === 'FCM_SERVICE_ACCOUNT_JSON' ? account : undefined } };
  const initialFetch = globalThis.fetch;
  let authCalls = 0, sendCalls = 0, errorCode = null;
  try {
    globalThis.fetch = async (url, init) => {
      if (url === 'https://oauth2.googleapis.com/token') {
        authCalls++;
        assert.ok(init.body.get('assertion').split('.').length === 3);
        return Response.json({ access_token: 'fake-oauth-token', expires_in: 3600 });
      }
      sendCalls++;
      assert.equal(url, 'https://fcm.googleapis.com/v1/projects/synthetic-firebase-project/messages:send');
      assert.equal(init.headers.authorization, 'Bearer fake-oauth-token');
      const body = JSON.parse(init.body).message;
      assert.equal(body.token, 'synthetic-device-token-1234567890');
      assert.equal(body.data.url, '/posts/test');
      assert.equal(body.data.recipientId, 'fake-user');
      assert.equal(body.notification.body, '@jero te ha mencionado en un comentario.');
      if (errorCode) return Response.json({ error: { details: [{ errorCode }] } }, { status: 404 });
      return Response.json({ name: 'fake-message' });
    };
    const endpoint = 'fcm:synthetic-device-token-1234567890';
    const notification = { title: 'Burger Wrapped', body: localizedNotificationBody('es', 'mention', 'jero'), targetUrl: '/posts/test', tag: 'test', recipientId: 'fake-user' };
    assert.equal(isFirebaseEndpoint(endpoint), true);
    assert.equal(isFirebaseEndpoint('https://push.example.invalid'), false);
    await sendFirebasePush(endpoint, notification);
    errorCode = 'SENDER_ID_MISMATCH';
    await assert.rejects(sendFirebasePush(endpoint, notification), { statusCode: 502 });
    errorCode = 'UNREGISTERED';
    await assert.rejects(sendFirebasePush(endpoint, notification), { statusCode: 410 });
    assert.equal(authCalls, 1);
    assert.equal(sendCalls, 3);
  } finally { globalThis.fetch = initialFetch; delete globalThis.Deno; }
});


test('social push text uses the recipient locale and falls back to English', () => {
  const expected = { en: 'mentioned you', es: 'te ha mencionado', fr: 'vous a mentionné', de: 'hat dich', it: 'ti ha menzionato', th: 'กล่าวถึงคุณ', ja: 'メンションしました' };
  for (const [language, phrase] of Object.entries(expected)) {
    assert.ok(localizedNotificationBody(language, 'mention', 'jero').includes(phrase));
    for (const type of ['mention', 'reply', 'comment', 'like', 'follow', 'group_invite']) {
      assert.ok(localizedNotificationBody(language, type, 'jero', 'Burgers').includes('jero'));
    }
  }
  assert.equal(localizedNotificationBody('xx', 'reply', 'jero'), '@jero replied to your comment.');
});
