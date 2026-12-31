import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activateNativeCache, getActiveNativeCache, NativeCache } from './nativeCache';

const mocks = vi.hoisted(() => ({
  native: true,
  writeFile: vi.fn(async ({ path }: { path: string }) => ({ uri: 'file:///' + path })),
  deleteFile: vi.fn(async () => {}),
  rmdir: vi.fn(async () => {}),
}));
vi.mock('@capacitor/core', () => ({ Capacitor: {
  isNativePlatform: () => mocks.native,
  convertFileSrc: (uri: string) => 'local:' + uri,
} }));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: { writeFile: mocks.writeFile, deleteFile: mocks.deleteFile, rmdir: mocks.rmdir },
}));

const base = 'https://test.supabase.co/storage/v1/object/public/';
const avatar = base + 'avatars/one/1.jpg';
const photo = base + 'food-photos/one/2.jpg';
const foreign = base + 'food-photos/two/2.jpg';
function mockDownload(size = 4) {
  const blob = new Blob([new Uint8Array(size)], { type: 'image/jpeg' });
  const fetcher = vi.fn(async () => ({
    ok: true, headers: new Headers({ 'content-length': String(size) }),
    blob: async () => blob,
  }));
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

beforeEach(() => {
  mocks.native = true;
  activateNativeCache(null);
  window.localStorage.clear();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co');
});
afterEach(() => {
  activateNativeCache(null);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('native media and data cache', () => {
  it('restores image and profile data on a cold start, using a local source and an allowlisted snapshot', async () => {
    const fetcher = mockDownload();
    const cache = new NativeCache('one');
    await cache.rememberImage(avatar, 'avatar');
    const profile = { username: 'Jero', avatar_url: avatar, is_admin: true, email: 'secret' };
    cache.writeProfile(profile);
    cache.writeStats(2026, [{ rating: 10 }]);
    cache.writeFollowCounts({ followers: 5, following: 0 });
    const restored = new NativeCache('one');
    expect(restored.readProfile()).toMatchObject({ username: 'Jero', avatar_url: avatar });
    expect(restored.readProfile()).not.toHaveProperty('is_admin');
    expect(restored.readProfile()).not.toHaveProperty('email');
    expect(restored.readStats(2026)).toEqual([{ rating: 10 }]);
    expect(restored.readFollowCounts()).toEqual({ followers: 5, following: 0 });
    expect(restored.getImage(avatar, 'avatar')).toMatch(/^local:file:/);
    await restored.rememberImage(avatar, 'avatar');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('deduplicates downloads, rejects signed/foreign/private photos and arbitrary URLs', async () => {
    const fetcher = mockDownload();
    const cache = new NativeCache('one');
    await Promise.all([cache.rememberImage(photo, 'photo'), cache.rememberImage(photo, 'photo')]);
    await cache.rememberImage(foreign, 'photo');
    await cache.rememberImage(photo + '?token=secret', 'photo', true);
    await cache.rememberImage('https://elsewhere.test/photo.jpg', 'photo', true);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await cache.rememberImage(foreign, 'photo', true);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(cache.getImage(foreign, 'photo')).toBeNull();
    expect(cache.getImage(foreign, 'photo', true)).toBeNull();
    await cache.rememberImage(base + 'avatars/two/1.jpg', 'avatar', true);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('evicts the oldest image to respect a storage limit and refetches missing files', async () => {
    const fetcher = mockDownload(4);
    const cache = new NativeCache('one', 5);
    await cache.rememberImage(avatar, 'avatar');
    await cache.rememberImage(photo, 'photo');
    expect(cache.getImage(avatar, 'avatar')).toBeNull();
    const local = cache.getImage(photo, 'photo')!;
    cache.invalidateImage(photo, local);
    expect(cache.getImage(photo, 'photo')).toBeNull();
    await cache.rememberImage(photo, 'photo');
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(mocks.deleteFile).toHaveBeenCalledTimes(2);
  });

  it('discards the previous account on logout and prevents old pending writes', async () => {
    mockDownload();
    activateNativeCache('one');
    const previous = getActiveNativeCache('one')!;
    previous.writeProfile({ username: 'Jero' });
    previous.writeStats(2026, [{ rating: 5 }]);
    previous.writeFollowCounts({ followers: 8, following: 4 });
    previous.writeNotifications({ rows: ['old'], pendingReadIds: ['old'] });
    const pending = previous.rememberImage(avatar, 'avatar');
    activateNativeCache('two');
    await pending;
    previous.writeProfile({ username: 'stale' });
    expect(previous.getImage(avatar, 'avatar')).toBeNull();
    expect(getActiveNativeCache('two')!.readProfile()).toBeNull();
    expect(getActiveNativeCache('two')!.readFollowCounts()).toBeNull();
    expect(getActiveNativeCache('two')!.readNotifications()).toBeNull();
    activateNativeCache('one');
    expect(getActiveNativeCache('one')!.readProfile()).toBeNull();
    expect(getActiveNativeCache('one')!.readStats(2026)).toBeNull();
    expect(getActiveNativeCache('one')!.readFollowCounts()).toBeNull();
    expect(getActiveNativeCache('one')!.readNotifications()).toBeNull();
    expect(mocks.writeFile).not.toHaveBeenCalled();
  });

  it('rejects invalid counts and expires old native snapshots', () => {
    const cache = new NativeCache('one');
    cache.writeFollowCounts({ followers: -1, following: 2 });
    expect(cache.readFollowCounts()).toBeNull();
    cache.writeFollowCounts({ followers: 1, following: 2 });
    const future = Date.now() + 8 * 24 * 60 * 60 * 1000;
    vi.spyOn(Date, 'now').mockReturnValueOnce(future);
    expect(cache.readFollowCounts()).toBeNull();
  });

  it('does not open a native cache on the website', () => {
    mocks.native = false;
    activateNativeCache('one');
    expect(getActiveNativeCache('one')).toBeNull();
  });
});
