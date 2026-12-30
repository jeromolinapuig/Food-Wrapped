type ServiceAccount = { project_id: string; client_email: string; private_key: string };
type CachedAccess = { token: string; expiresAt: number };
let cached: CachedAccess | undefined;
let refreshing: Promise<CachedAccess> | undefined;

const encode = (input: Uint8Array | string) => {
  const arr = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  return btoa(String.fromCharCode(...arr)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
};
const getConfiguration = (): ServiceAccount => {
  let obj: ServiceAccount;
  try { obj = JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT_JSON') ?? ''); }
  catch { throw new Error('Firebase push is not configured'); }
  if (!obj || !/^[a-z][a-z0-9-]{4,29}$/.test(obj.project_id) ||
      typeof obj.client_email !== 'string' || typeof obj.private_key !== 'string') {
    throw new Error('Firebase push is not configured');
  }
  return obj;
};

async function fetchAccessToken(account: ServiceAccount): Promise<CachedAccess> {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  };
  const unsigned = encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + encode(JSON.stringify(claims));
  const keyBytes = Uint8Array.from(atob(account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '')), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', keyBytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)));
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + encode(signature) }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Firebase authentication failed');
  const data = await response.json() as { access_token?: string; expires_in?: number };
  if (!data.access_token || typeof data.expires_in !== 'number') throw new Error('Firebase authentication response was invalid');
  return { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
}

async function accessToken(account: ServiceAccount) {
  if (cached && cached.expiresAt > Date.now() + 60000) return cached.token;
  refreshing ??= fetchAccessToken(account).finally(() => { refreshing = undefined; });
  cached = await refreshing;
  return cached.token;
}

export const isFirebaseEndpoint = (endpoint: string) => endpoint.startsWith('fcm:');

export async function sendFirebasePush(endpoint: string, notification: {
  title: string; body: string; targetUrl: string; tag: string; recipientId?: string;
}) {
  const token = endpoint.slice(4);
  if (!isFirebaseEndpoint(endpoint) || !/^[A-Za-z0-9_:-]{20,4096}$/.test(token)) throw new Error('Invalid Firebase token');
  const account = getConfiguration();
  const response = await fetch('https://fcm.googleapis.com/v1/projects/' + account.project_id + '/messages:send', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + await accessToken(account), 'content-type': 'application/json' },
    body: JSON.stringify({ message: {
      token,
      notification: { title: notification.title, body: notification.body },
      data: { url: notification.targetUrl, ...(notification.recipientId ? { recipientId: notification.recipientId } : {}) },
      android: { ttl: '3600s', notification: { tag: notification.tag, channel_id: 'burger-wrapped' } },
    } }),
    signal: AbortSignal.timeout(10000),
  });
  if (response.ok) return;
  const details = await response.json().catch(() => null) as { error?: { details?: { errorCode?: string }[] } } | null;
  const unregistered = details?.error?.details?.some(item => item.errorCode === 'UNREGISTERED') === true;
  if (response.status === 401) cached = undefined;
  // Only an explicit UNREGISTERED result invalidates a token. A wrong project,
  // invalid request or permissions failure must not delete subscriptions.
  throw Object.assign(new Error('Firebase push delivery failed'), { statusCode: unregistered ? 410 : 502 });
}
