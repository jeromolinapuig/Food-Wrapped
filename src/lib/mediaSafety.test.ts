import { describe, expect, it, vi } from 'vitest';
import { accountDeletionEnabled, ownedPath, publicPhotoPath, removeOwnedMedia } from '../../supabase/functions/_shared/mediaSafety';
const owner = 'aa000000-0000-4000-8000-000000000001';
const other = 'aa000000-0000-4000-8000-000000000002';
const origin = 'https://example.supabase.co';
describe('moderation storage safety', () => {
  it('only accepts the correct owner, bucket and origin', () => {
    expect(publicPhotoPath(origin + '/storage/v1/object/public/avatars/' + owner + '/avatar.jpg', origin, 'avatars', owner)).toBe(owner + '/avatar.jpg');
    expect(() => ownedPath(other + '/avatar.jpg', owner)).toThrow();
    expect(() => ownedPath(owner + '/../avatar.jpg', owner)).toThrow();
    expect(() => publicPhotoPath('https://external.invalid/storage/v1/object/public/avatars/' + owner + '/avatar.jpg', origin, 'avatars', owner)).toThrow();
    expect(() => publicPhotoPath(origin + '/storage/v1/object/public/food-photos/' + owner + '/avatar.jpg', origin, 'avatars', owner)).toThrow();
  });
  it('rejects a mixed-owner inventory before any removal', async () => {
    const remove = vi.fn(), exists = vi.fn();
    await expect(removeOwnedMedia([
      {bucket_id:'avatars',object_name: owner + '/avatar.jpg'},
      {bucket_id:'food-photos',object_name: other + '/photo.jpg'}
    ], owner, remove, exists)).rejects.toThrow();
    expect(remove).not.toHaveBeenCalled();
  });
  it('deduplicates and verifies deletion; fails if an object remains', async () => {
    const item = {bucket_id:'avatars', object_name:owner + '/avatar.jpg'};
    const remove = vi.fn().mockResolvedValue(undefined), exists = vi.fn().mockResolvedValue(false);
    await removeOwnedMedia([item,item],owner,remove,exists);
    expect(remove).toHaveBeenCalledWith('avatars',[item.object_name]);
    expect(exists).toHaveBeenCalledTimes(1);
    exists.mockResolvedValue(true);
    await expect(removeOwnedMedia([item],owner,remove,exists)).rejects.toThrow('not verified');
  });
});

describe('scoped account deletion rollout', () => {
  it('is disabled by default and requires the explicit global switch', () => {
    expect(accountDeletionEnabled(owner)).toBe(false);
    expect(accountDeletionEnabled(owner, 'false')).toBe(false);
    expect(accountDeletionEnabled(owner, 'true')).toBe(true);
    expect(accountDeletionEnabled('invalid', 'true')).toBe(false);
  });
  it('only enables the configured disposable account, even with a global switch', () => {
    expect(accountDeletionEnabled(owner, undefined, owner)).toBe(true);
    expect(accountDeletionEnabled(owner, 'false', owner.toUpperCase())).toBe(true);
    expect(accountDeletionEnabled(other, undefined, owner)).toBe(false);
    expect(accountDeletionEnabled(other, 'true', owner)).toBe(false);
    expect(accountDeletionEnabled(owner, 'true', '')).toBe(false);
    expect(accountDeletionEnabled(owner, 'true', 'invalid')).toBe(false);
  });
});
