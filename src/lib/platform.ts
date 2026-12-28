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
