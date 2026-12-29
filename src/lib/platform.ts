import { Capacitor } from '@capacitor/core';

export const PUBLIC_WEB_ORIGIN = 'https://burger-wrapped.es';
export const NATIVE_AUTH_SCHEME = 'es.burgerwrapped.app:';
export type AuthReturnPath = '/login' | '/reset-password';

export const isNativeApp = () => Capacitor.isNativePlatform();
export const nativeAuthEnabled = () => isNativeApp() &&
  String(import.meta.env.VITE_NATIVE_AUTH_ENABLED ?? '').toLowerCase() === 'true';

export const getPublicOrigin = () => isNativeApp() ? PUBLIC_WEB_ORIGIN : window.location.origin;

export const getAuthRedirect = (path: AuthReturnPath) => nativeAuthEnabled()
  ? `${NATIVE_AUTH_SCHEME}//auth${path}`
  : `${getPublicOrigin()}${path}`;

export function parseNativeAuthCallback(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== NATIVE_AUTH_SCHEME || url.hostname !== 'auth' || url.port || url.username || url.password || url.hash) return null;
    if (url.pathname !== '/login' && url.pathname !== '/reset-password') return null;
    const codes = url.searchParams.getAll('code');
    const code = codes.length === 1 && codes[0] ? codes[0] : null;
    return { path: url.pathname as AuthReturnPath, code };
  } catch {
    return null;
  }
}

export function parsePushNavigation(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 500 || !value.startsWith('/') ||
      value.startsWith('//') || /[\\\u0000-\u001f]/.test(value)) return null;
  try {
    const url = new URL(value, PUBLIC_WEB_ORIGIN);
    if (url.origin !== PUBLIC_WEB_ORIGIN || url.username || url.password) return null;
    if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}
