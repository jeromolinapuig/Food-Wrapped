import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NativeCacheContext } from '../../context/NativeCacheContext';
import type { NativeCache } from '../../lib/nativeCache';
import { CachedImage } from './CachedImage';

describe('CachedImage', () => {
  it('shows the native file immediately and falls back to the original URL if the OS removed it', () => {
    const src = 'https://test.supabase.co/avatar.jpg';
    const cache = {
      getImage: vi.fn(() => 'https://localhost/_capacitor_file_/cached.jpg'),
      rememberImage: vi.fn(),
      invalidateImage: vi.fn(),
    };
    render(<NativeCacheContext.Provider value={cache as unknown as NativeCache}>
      <CachedImage kind="avatar" src={src} alt="Avatar" />
    </NativeCacheContext.Provider>);
    const image = screen.getByAltText('Avatar');
    expect(image).toHaveAttribute('src', 'https://localhost/_capacitor_file_/cached.jpg');
    fireEvent.error(image);
    expect(cache.invalidateImage).toHaveBeenCalledWith(src, 'https://localhost/_capacitor_file_/cached.jpg');
    expect(image).toHaveAttribute('src', src);
    fireEvent.load(image);
    expect(cache.rememberImage).toHaveBeenCalledWith(src, 'avatar', false);
  });

  it('keeps the normal remote URL without the native provider', () => {
    const src = 'https://test.supabase.co/avatar.jpg';
    render(<CachedImage kind="avatar" src={src} alt="Avatar" />);
    expect(screen.getByAltText('Avatar')).toHaveAttribute('src', src);
  });
});
