import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPhotoLocationPreference, setPhotoLocationPreference } from './photoLocationPreference';
import { pickNativeRestaurantPhoto, resolveNativePhotoAccess } from './nativePhotoLocation';

const native = vi.hoisted(() => ({
  checkPhotoAccess: vi.fn(),
  requestPhotoAccess: vi.fn(),
  pickPhoto: vi.fn(),
  deleteFile: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { convertFileSrc: (uri: string) => uri },
  registerPlugin: () => native,
}));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: { deleteFile: native.deleteFile },
}));

describe('optional native photo GPS access', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    native.checkPhotoAccess.mockResolvedValue({ granted: false });
    native.requestPhotoAccess.mockResolvedValue({ granted: false });
    native.pickPhoto.mockResolvedValue({ cancelled: true });
    native.deleteFile.mockResolvedValue(undefined);
  });

  it('requests once, remembers a grant, and reuses it on later selections', async () => {
    native.requestPhotoAccess.mockResolvedValue({ granted: true });
    expect(await resolveNativePhotoAccess('granted-user')).toBe(true);
    expect(getPhotoLocationPreference('granted-user')).toBe('enabled');
    native.checkPhotoAccess.mockResolvedValue({ granted: true });
    expect(await resolveNativePhotoAccess('granted-user')).toBe(true);
    expect(native.requestPhotoAccess).toHaveBeenCalledTimes(1);
  });

  it('remembers a denial per account and leaves photo selection available', async () => {
    await pickNativeRestaurantPhoto('denied-user');
    await pickNativeRestaurantPhoto('denied-user');
    expect(native.requestPhotoAccess).toHaveBeenCalledTimes(1);
    expect(native.pickPhoto).toHaveBeenCalledWith({ original: false, document: false });
    expect(getPhotoLocationPreference('denied-user')).toBe('disabled');
    expect(getPhotoLocationPreference('other-user')).toBe('ask');
  });

  it('does not request again after revocation, unless explicitly re-enabled', async () => {
    setPhotoLocationPreference('revoked-user', 'enabled');
    expect(await resolveNativePhotoAccess('revoked-user')).toBe(false);
    expect(native.requestPhotoAccess).not.toHaveBeenCalled();
    setPhotoLocationPreference('revoked-user', 'ask');
    native.requestPhotoAccess.mockResolvedValue({ granted: true });
    expect(await resolveNativePhotoAccess('revoked-user')).toBe(true);
    expect(native.requestPhotoAccess).toHaveBeenCalledTimes(1);
  });

  it('still permits selecting a photo when the permission API fails', async () => {
    native.checkPhotoAccess.mockRejectedValueOnce(new Error('Unavailable'));
    expect(await pickNativeRestaurantPhoto('error-user')).toBeNull();
    expect(native.pickPhoto).toHaveBeenCalledWith({ original: false, document: false });
    expect(getPhotoLocationPreference('error-user')).toBe('disabled');
  });

  it('returns the original selected bytes and clears the private temporary file', async () => {
    setPhotoLocationPreference('file-user', 'enabled');
    native.checkPhotoAccess.mockResolvedValue({ granted: true });
    native.pickPhoto.mockResolvedValue({ uri: 'file:///cache/photo.tmp', cachePath: 'selected-photo-location/photo.tmp', name: 'photo.heic', mimeType: 'image/heic' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['original-bytes']) }));
    try {
      const file = await pickNativeRestaurantPhoto('file-user', true);
      expect(file?.name).toBe('photo.heic');
      expect(file?.type).toBe('image/heic');
      expect(file?.size).toBe(14);
      expect(native.pickPhoto).toHaveBeenCalledWith({ original: true, document: true });
      expect(native.deleteFile).toHaveBeenCalledWith({ path: 'selected-photo-location/photo.tmp', directory: 'CACHE' });
    } finally { vi.unstubAllGlobals(); }
  });
});
