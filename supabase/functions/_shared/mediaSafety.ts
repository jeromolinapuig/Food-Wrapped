export const managedBuckets = ['avatars', 'food-photos', 'entry-extra-photos'] as const;
export type Bucket = typeof managedBuckets[number];
export type MediaObject = { bucket_id: string; object_name: string };
export const uuid = (value: unknown): value is string => typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

// A configured test target is an exclusive allowlist, even if the global
// enable switch has been set. Invalid test configuration fails closed.
export function accountDeletionEnabled(target: string, enabled?: string, testTarget?: string): boolean {
  if (!uuid(target)) return false;
  if (testTarget !== undefined) return uuid(testTarget) && testTarget.toLowerCase() === target.toLowerCase();
  return enabled === 'true';
}

export function ownedPath(value: string, owner: string): string {
  const segments = value.split('/');
  if (!uuid(owner) || segments.length < 2 || segments[0] !== owner ||
      segments.some(segment => !/^[a-zA-Z0-9_.-]+$/.test(segment) || segment === '.' || segment === '..')) {
    throw new Error('Unrecognised media ownership');
  }
  return value;
}

export function publicPhotoPath(value: string, origin: string, bucket: 'avatars' | 'food-photos', owner: string): string {
  const url = new URL(value);
  const marker = `/storage/v1/object/public/${bucket}/`;
  if (url.origin !== new URL(origin).origin || url.username || url.password || url.search || url.hash ||
      !url.pathname.startsWith(marker)) throw new Error('Unrecognised media URL');
  return ownedPath(decodeURIComponent(url.pathname.slice(marker.length)), owner);
}

export function validateOwnedMedia(objects: MediaObject[], owner: string): { bucket_id: Bucket; object_name: string }[] {
  return objects.map(object => {
    if (!managedBuckets.includes(object.bucket_id as Bucket)) throw new Error('Unknown storage bucket');
    return { bucket_id: object.bucket_id as Bucket, object_name: ownedPath(object.object_name, owner) };
  });
}

// Receives a server-verified inventory, not caller-provided paths.
export async function removeOwnedMedia(
  objects: MediaObject[], owner: string,
  remove: (bucket: Bucket, names: string[]) => Promise<void>,
  verify: (bucket: Bucket, name: string) => Promise<boolean>,
) {
  const safe = validateOwnedMedia(objects, owner);
  for (const bucket of managedBuckets) {
    const names = [...new Set(safe.filter(o => o.bucket_id === bucket).map(o => o.object_name))];
    for (let offset = 0; offset < names.length; offset += 50) await remove(bucket, names.slice(offset, offset + 50));
    for (const name of names) if (await verify(bucket, name)) throw new Error('Media removal not verified');
  }
}
