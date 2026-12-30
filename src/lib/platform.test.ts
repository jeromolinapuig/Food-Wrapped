import { afterEach, describe, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { getAuthRedirect, getPublicOrigin, parseNativeAuthCallback, parsePushNavigation } from './platform';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('mobile platform boundaries', () => {
  it('keeps web redirects and publicly shared URLs on the current web origin', () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
    vi.stubEnv('VITE_NATIVE_AUTH_ENABLED', 'true');
    expect(getAuthRedirect('/login')).toBe(`${window.location.origin}/login`);
    expect(getPublicOrigin()).toBe(window.location.origin);
  });
  it('uses the public web origin in native builds before auth is configured', () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.stubEnv('VITE_NATIVE_AUTH_ENABLED', 'false');
    expect(getAuthRedirect('/reset-password')).toBe('https://burger-wrapped.es/reset-password');
    expect(getPublicOrigin()).toBe('https://burger-wrapped.es');
  });
  it('uses the app callback only for native builds with enabled auth', () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.stubEnv('VITE_NATIVE_AUTH_ENABLED', 'true');
    expect(getAuthRedirect('/login')).toBe('es.burgerwrapped.app://auth/login');
    expect(getAuthRedirect('/reset-password')).toBe('es.burgerwrapped.app://auth/reset-password');
  });
  it('validates callback routes and refuses other schemes, hosts and duplicate codes', () => {
    expect(parseNativeAuthCallback('es.burgerwrapped.app://auth/login?code=abc')).toEqual({ path: '/login', code: 'abc' });
    expect(parseNativeAuthCallback('es.burgerwrapped.app://auth/reset-password?code=abc')).toEqual({ path: '/reset-password', code: 'abc' });
    expect(parseNativeAuthCallback('https://auth/login?code=abc')).toBeNull();
    expect(parseNativeAuthCallback('es.burgerwrapped.app://evil/login?code=abc')).toBeNull();
    expect(parseNativeAuthCallback('es.burgerwrapped.app://auth/admin?code=abc')).toBeNull();
    expect(parseNativeAuthCallback('es.burgerwrapped.app://auth/login?code=a&code=b')?.code).toBeNull();
  });
});

describe('notification navigation', () => {
  it('accepts relative app routes and refuses external destinations', () => {
    expect(parsePushNavigation('/posts/abc')).toBe('/posts/abc');
    expect(parsePushNavigation('/groups?tab=invites')).toBe('/groups?tab=invites');
    for (const value of ['https://evil.example', '//evil.example', '/\\evil.example', '/admin/reports', '/a/../admin/reports', null]) {
      expect(parsePushNavigation(value)).toBeNull();
    }
  });
});
