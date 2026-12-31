import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { parseFollowCounts, type FollowCounts } from './followCounts';

export type ImageKind = 'avatar' | 'photo';
export type NativeProfile = {
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  equipped_frame: 'gold' | 'silver' | 'bronze' | null;
  is_private: boolean | null;
  bio: string | null;
  favorite_burger_type: string | null;
  favorite_sauce: string | null;
  favorite_doneness: string | null;
  favorite_bread: string | null;
};

type ImageRecord = { url: string; path: string; uri: string; bytes: number; used: number };
type Manifest = { directory: string; images: ImageRecord[] };
const PREFIX = 'bw-native-cache-v1:';
const ACCOUNT_KEY = PREFIX + 'account';
const MAX_BYTES = 100 * 1024 * 1024;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_AGE = 30 * 24 * 60 * 60 * 1000;
const MAX_SNAPSHOT_AGE = 7 * 24 * 60 * 60 * 1000;
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join("");
const safeId = (id: string) => /^[\w-]{1,100}$/.test(id);
const read = <T>(key: string): T | null => {
  try { return JSON.parse(window.localStorage.getItem(key) ?? 'null') as T | null; } catch { return null; }
};
const write = (key: string, value: unknown) => {
  try { window.localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
};
const remove = (key: string) => { try { window.localStorage.removeItem(key); } catch { /* optional cache */ } };
const deleteFile = (path: string) => Filesystem.deleteFile({ path, directory: Directory.Cache }).catch(() => {});
const deleteDirectory = (path: string) => Filesystem.rmdir({ path, directory: Directory.Cache, recursive: true }).catch(() => {});
const validDirectory = (directory: unknown, account: string): directory is string =>
  typeof directory === 'string' && directory.startsWith('bw-native-cache/' + account + '/') &&
  /^[\w-]+$/.test(directory.slice(('bw-native-cache/' + account + '/').length));

function profileFields(input: Partial<NativeProfile>): NativeProfile {
  const str = (v: unknown) => typeof v === 'string' ? v : null;
  return {
    username: str(input.username), display_name: str(input.display_name), avatar_url: str(input.avatar_url),
    equipped_frame: input.equipped_frame === 'gold' || input.equipped_frame === 'silver' || input.equipped_frame === 'bronze' ? input.equipped_frame : null,
    is_private: typeof input.is_private === 'boolean' ? input.is_private : null,
    bio: str(input.bio), favorite_burger_type: str(input.favorite_burger_type),
    favorite_sauce: str(input.favorite_sauce), favorite_doneness: str(input.favorite_doneness),
    favorite_bread: str(input.favorite_bread),
  };
}

function imageAllowed(url: string, accountId: string, kind: ImageKind) {
  try {
    const source = new URL(url);
    const origin = new URL(import.meta.env.VITE_SUPABASE_URL);
    if (source.origin !== origin.origin || source.protocol !== 'https:' || source.search || source.hash || source.username || source.password) return false;
    const match = /^\/storage\/v1\/object\/public\/(avatars|food-photos)\/([\w-]+)\/.+/.exec(source.pathname);
    if (!match) return false;
    return match[2] === accountId && (kind === 'avatar' ? match[1] === 'avatars' : match[1] === 'food-photos');
  } catch { return false; }
}

const blobAsBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});

export class NativeCache {
  readonly accountId: string;
  private readonly key: string;
  private readonly directory: string;
  private readonly images = new Map<string, ImageRecord>();
  private readonly pending = new Map<string, Promise<void>>();
  private queue = Promise.resolve();
  private enabled = true;

  private readonly maxBytes: number;

  constructor(accountId: string, maxBytes = MAX_BYTES) {
    this.accountId = accountId;
    this.maxBytes = maxBytes;
    this.key = PREFIX + accountId;
    const manifest = read<Manifest>(this.key + ':images');
    this.directory = validDirectory(manifest?.directory, accountId)
      ? manifest!.directory : 'bw-native-cache/' + accountId + '/' + randomId();
    for (const entry of Array.isArray(manifest?.images) ? manifest.images : []) {
      if (typeof entry?.url === 'string' && typeof entry.uri === 'string' && typeof entry.path === 'string' &&
        entry.path.startsWith(this.directory + '/') && /^[\w.-]+$/.test(entry.path.slice(this.directory.length + 1)) &&
        Number.isFinite(entry.bytes) && entry.bytes > 0 && Number.isFinite(entry.used)) {
        if (imageAllowed(entry.url, accountId, 'avatar') || imageAllowed(entry.url, accountId, 'photo')) this.images.set(entry.url, entry);
        else void deleteFile(entry.path);
      }
    }
    this.prune();
  }

  private persistImages() {
    return this.enabled && write(this.key + ':images', { directory: this.directory, images: [...this.images.values()] });
  }

  private prune() {
    const sorted = [...this.images.values()].sort((a, b) => a.used - b.used);
    let bytes = sorted.reduce((sum, item) => sum + item.bytes, 0);
    for (const item of sorted) {
      if (bytes <= this.maxBytes && this.images.size <= 1000 && Date.now() - item.used <= MAX_IMAGE_AGE) continue;
      this.images.delete(item.url);
      bytes -= item.bytes;
      void deleteFile(item.path);
    }
    this.persistImages();
  }

  getImage(url: string, kind: ImageKind, _allowForeign = false) {
    if (!this.enabled || !imageAllowed(url, this.accountId, kind)) return null;
    const entry = this.images.get(url);
    return entry && Date.now() - entry.used <= MAX_IMAGE_AGE ? Capacitor.convertFileSrc(entry.uri) : null;
  }

  invalidateImage(url: string, localSource: string) {
    const entry = this.images.get(url);
    if (!this.enabled || !entry || Capacitor.convertFileSrc(entry.uri) !== localSource) return;
    this.images.delete(url);
    this.persistImages();
    void deleteFile(entry.path);
  }

  rememberImage(url: string, kind: ImageKind, _allowForeign = false): Promise<void> {
    if (!this.enabled || !imageAllowed(url, this.accountId, kind)) return Promise.resolve();
    const previous = this.images.get(url);
    if (previous && Date.now() - previous.used <= MAX_IMAGE_AGE) {
      if (Date.now() - previous.used > 60_000) {
        previous.used = Date.now();
        this.persistImages();
      }
      return Promise.resolve();
    }
    const existing = this.pending.get(url);
    if (existing) return existing;
    if (this.pending.size >= 24) return Promise.resolve();
    // Serialize downloads/writes to keep memory and filesystem use bounded.
    const task = this.queue.then(async () => {
      if (!this.enabled) return;
      const response = await fetch(url, { cache: 'force-cache', credentials: 'omit', redirect: 'error' });
      if (!response.ok || Number(response.headers.get('content-length')) > MAX_IMAGE_BYTES) return;
      const blob = await response.blob();
      const extension = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' } as Record<string, string>)[blob.type];
      if (!extension || !blob.size || blob.size > Math.min(MAX_IMAGE_BYTES, this.maxBytes) || !this.enabled) return;
      const data = await blobAsBase64(blob);
      if (!this.enabled || !data) return;
      const path = this.directory + '/' + randomId() + '.' + extension;
      const result = await Filesystem.writeFile({ path, directory: Directory.Cache, recursive: true, data });
      if (!this.enabled) { await deleteFile(path); return; }
      const old = this.images.get(url);
      if (old) void deleteFile(old.path);
      this.images.set(url, { url, path, uri: result.uri, bytes: blob.size, used: Date.now() });
      this.prune();
      if (!this.persistImages()) { this.images.delete(url); await deleteFile(path); }
    }).catch(() => { /* cache failure must not block remote images */ }).finally(() => this.pending.delete(url));
    this.pending.set(url, task);
    this.queue = task;
    return task;
  }

  readProfile(): NativeProfile | null {
    const saved = this.enabled ? read<{ at: number; value: NativeProfile }>(this.key + ':profile') : null;
    return saved?.value && Date.now() - saved.at <= MAX_SNAPSHOT_AGE ? profileFields(saved.value) : null;
  }

  writeProfile(value: Partial<NativeProfile>) {
    if (this.enabled) write(this.key + ':profile', { at: Date.now(), value: profileFields(value) });
  }

  clearProfile() { if (this.enabled) remove(this.key + ':profile'); }

  readFollowCounts(): FollowCounts | null {
    const saved = this.enabled ? read<{ at: number; value: unknown }>(this.key + ':follow-counts') : null;
    return saved && Number.isFinite(saved.at) && Date.now() - saved.at <= MAX_SNAPSHOT_AGE
      ? parseFollowCounts(saved.value) : null;
  }

  writeFollowCounts(value: FollowCounts) {
    const counts = parseFollowCounts(value);
    if (this.enabled && counts) write(this.key + ':follow-counts', { at: Date.now(), value: counts });
  }

  readNotifications<T>(): T | null {
    const saved = this.enabled ? read<{ at: number; value: T }>(this.key + ':notifications') : null;
    return saved?.value && Date.now() - saved.at <= MAX_SNAPSHOT_AGE ? saved.value : null;
  }

  writeNotifications<T>(value: T) {
    if (!this.enabled) return;
    const serialized = JSON.stringify({ at: Date.now(), value });
    if (serialized.length > 500_000) { remove(this.key + ':notifications'); return; }
    try { window.localStorage.setItem(this.key + ':notifications', serialized); } catch { /* optional cache */ }
  }

  clearNotifications() { if (this.enabled) remove(this.key + ':notifications'); }


  readStats<T>(year: number): T[] | null {
    const saved = this.enabled ? read<{ at: number; value: T[] }>(this.key + ':stats:' + year) : null;
    return Array.isArray(saved?.value) && Date.now() - saved!.at <= MAX_SNAPSHOT_AGE ? saved!.value : null;
  }

  writeStats<T>(year: number, value: T[]) {
    if (!this.enabled) return;
    const serialized = JSON.stringify({ at: Date.now(), value });
    if (serialized.length > 500_000) { remove(this.key + ':stats:' + year); return; }
    const storedYears = read<number[]>(this.key + ':years');
    const years = Array.isArray(storedYears) ? storedYears.filter(Number.isInteger) : [];
    const next = [year, ...years.filter(y => y !== year)].slice(0, 3);
    for (const old of years) if (!next.includes(old)) remove(this.key + ':stats:' + old);
    try { window.localStorage.setItem(this.key + ':stats:' + year, serialized); write(this.key + ':years', next); } catch { /* optional cache */ }
  }

  deactivate() {
    this.enabled = false;
    removeAccountData(this.accountId);
    this.images.clear();
    void this.queue.then(() => deleteDirectory(this.directory));
  }
}

function removeAccountData(id: string) {
  const key = PREFIX + id;
  remove(key + ':images');
  remove(key + ':profile');
  remove(key + ':notifications');
  remove(key + ':follow-counts');
  const years = read<number[]>(key + ':years');
  for (const year of Array.isArray(years) ? years.filter(Number.isInteger) : []) remove(key + ':stats:' + year);
  remove(key + ':years');
}

let activeCache: NativeCache | null = null;
export function activateNativeCache(accountId: string | null) {
  if (!Capacitor.isNativePlatform()) return;
  if (accountId && !safeId(accountId)) accountId = null;
  if (activeCache?.accountId === accountId) return;
  const previous = read<string>(ACCOUNT_KEY);
  if (activeCache) {
    activeCache.deactivate();
    activeCache = null;
  } else if (previous && previous !== accountId && safeId(previous)) {
    const manifest = read<Manifest>(PREFIX + previous + ':images');
    removeAccountData(previous);
    if (validDirectory(manifest?.directory, previous)) void deleteDirectory(manifest!.directory);
  }
  if (accountId) {
    activeCache = new NativeCache(accountId);
    write(ACCOUNT_KEY, accountId);
  } else remove(ACCOUNT_KEY);
}

export function getActiveNativeCache(accountId?: string) {
  return accountId && activeCache?.accountId === accountId ? activeCache : null;
}
