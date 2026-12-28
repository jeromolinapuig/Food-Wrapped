import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { shareImageFile, shareNativeContent } from './imageSharing';

const { writeFile, readdir, rmdir, share, webShare, canShare } = vi.hoisted(() => ({
  writeFile: vi.fn(), readdir: vi.fn(), rmdir: vi.fn(),
  share: vi.fn(), webShare: vi.fn(), canShare: vi.fn(),
}));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: { writeFile, readdir, rmdir },
}));
vi.mock('@capacitor/share', () => ({ Share: { share } }));

const image = () => new Blob(['image'], { type: 'image/png' });

describe('image sharing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    writeFile.mockResolvedValue({ uri: 'file:///cache/share-images/wrapped.png' });
    readdir.mockResolvedValue({ files: [] });
    rmdir.mockResolvedValue(undefined);
    share.mockResolvedValue({});
    webShare.mockResolvedValue(undefined);
    canShare.mockReturnValue(true);
    Object.defineProperty(navigator, 'share', { configurable: true, value: webShare });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShare });
  });
  afterEach(() => vi.restoreAllMocks());

  it('passes a real cached PNG URI to native sharing without Web Share', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    expect(await shareImageFile(image(), 'burger-wrapped-2026.png')).toBe(true);
    expect(writeFile).toHaveBeenCalledWith({
      directory: 'CACHE', recursive: true,
      path: expect.stringMatching(/^share-images\/\d+-[a-f0-9]+\/burger-wrapped-2026\.png$/),
      data: 'aW1hZ2U=',
    });
    expect(share).toHaveBeenCalledWith({ files: ['file:///cache/share-images/wrapped.png'], title: 'burger-wrapped-2026.png' });
    expect(webShare).not.toHaveBeenCalled();
    expect(canShare).not.toHaveBeenCalled();
  });

  it('writes a post image even when native share is dismissed, without downloading or treating cancellation as failure', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    share.mockRejectedValueOnce({ message: 'Share canceled' });
    expect(await shareImageFile(image(), 'burger-wrapped-smash.png')).toBe(true);
    expect(writeFile).toHaveBeenCalledWith(expect.objectContaining({ path: expect.stringMatching(/burger-wrapped-smash\.png$/) }));
    expect(webShare).not.toHaveBeenCalled();
  });

  it('propagates actual native filesystem and sharing failures', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    writeFile.mockRejectedValueOnce(new Error('Out of space'));
    await expect(shareImageFile(image(), 'wrapped.png')).rejects.toThrow('Out of space');
    expect(share).not.toHaveBeenCalled();
    share.mockRejectedValueOnce(new Error('No share activity'));
    await expect(shareImageFile(image(), 'wrapped.png')).rejects.toThrow('No share activity');
    expect(webShare).not.toHaveBeenCalled();
  });

  it('only prunes share cache directories older than 24 hours', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    const now = 1760000000000;
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const stale = `${now - 25 * 60 * 60 * 1000}-abcdef`;
    const recent = `${now - 60 * 60 * 1000}-abcdef`;
    readdir.mockResolvedValue({ files: [
      { name: stale, type: 'directory' }, { name: recent, type: 'directory' },
      { name: 'other', type: 'directory' }, { name: stale + '2', type: 'file' },
    ] });
    await shareImageFile(image(), 'wrapped.png');
    expect(rmdir).toHaveBeenCalledExactlyOnceWith({ directory: 'CACHE', path: `share-images/${stale}`, recursive: true });
  });

  it('keeps the web File-sharing flow and its unsupported fallback', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
    expect(await shareImageFile(image(), 'wrapped.png')).toBe(true);
    const payload = webShare.mock.calls[0][0];
    expect(payload.title).toBe('wrapped.png');
    expect(payload.files[0]).toBeInstanceOf(File);
    expect(payload.files[0]).toMatchObject({ name: 'wrapped.png', type: 'image/png' });
    expect(writeFile).not.toHaveBeenCalled();
    expect(share).not.toHaveBeenCalled();
    canShare.mockReturnValue(false);
    expect(await shareImageFile(image(), 'wrapped.png')).toBe(false);
  });

  it('passes links directly to the system share sheet and handles dismissal', async () => {
    share.mockRejectedValueOnce({ message: 'Share canceled' });
    await expect(shareNativeContent({ url: 'https://burger-wrapped.es/posts/1' })).resolves.toBeUndefined();
    expect(share).toHaveBeenCalledWith({ url: 'https://burger-wrapped.es/posts/1' });
  });
});
