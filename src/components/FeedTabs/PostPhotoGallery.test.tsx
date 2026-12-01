import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PostPhotoGallery } from './PostPhotoGallery';
import { signExtraPhoto } from '../../utils/entryExtraPhotos';

vi.mock('../../utils/entryExtraPhotos', () => ({
  signExtraPhoto: vi.fn().mockResolvedValue('/extras.jpg'),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('starts downloading extras when the gallery nears the viewport, before the cover changes', async () => {
  let intersect: (isIntersecting: boolean) => void = () => undefined;
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) {
      intersect = (isIntersecting) => callback([{ isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
    }
    observe() {}
    disconnect() {}
  });
  const { container } = render(
    <PostPhotoGallery cover={<img src="/cover.jpg" alt="Cover" />}
      paths={['owner/side.jpg', 'owner/drink.jpg']} alt="Extra photo" onOpen={vi.fn()} />,
  );
  act(() => intersect(false));
  expect(signExtraPhoto).not.toHaveBeenCalled();

  await act(async () => intersect(true));
  expect(signExtraPhoto).toHaveBeenNthCalledWith(1, 'owner/side.jpg');
  expect(signExtraPhoto).toHaveBeenNthCalledWith(2, 'owner/drink.jpg');
  const images = container.querySelectorAll('img[alt="Extra photo"]');
  expect(images).toHaveLength(2);
  images.forEach((image) => {
    expect(image).toHaveAttribute('loading', 'eager');
    expect(image).toHaveAttribute('src', '/extras.jpg');
  });
  expect(screen.getByText('1/3')).toBeInTheDocument();

  const track = container.querySelector<HTMLDivElement>('.bw-post-gallery-track')!;
  Object.defineProperty(track, 'clientWidth', { value: 300 });
  track.scrollLeft = 300;
  fireEvent.scroll(track);
  expect(screen.getByText('2/3')).toBeInTheDocument();
  expect(signExtraPhoto).toHaveBeenCalledTimes(2);
  expect(container.querySelectorAll('img[alt="Extra photo"]')[0]).toBe(images[0]);
});

it('returns to idle after inactivity while the compact arrows remain usable', async () => {
  vi.useFakeTimers();
  const open = vi.fn();
  const { container } = render(
    <PostPhotoGallery cover={<img src="/cover.jpg" alt="Cover" />} paths={['owner/extra.jpg']}
      alt="Entry photo" onOpen={open} />,
  );
  const track = container.querySelector<HTMLDivElement>('.bw-post-gallery-track')!;
  const scrollTo = vi.fn();
  Object.defineProperty(track, 'scrollTo', { value: scrollTo });
  Object.defineProperty(track, 'clientWidth', { value: 300 });
  const next = screen.getByRole('button', { name: 'addEntry.nextPhoto' });
  const previous = screen.getByRole('button', { name: 'addEntry.previousPhoto' });
  const gallery = screen.getByRole('group', { name: 'addEntry.photoLabel' });

  expect(signExtraPhoto).not.toHaveBeenCalled();
  expect(gallery).not.toHaveClass('is-showing-controls');
  fireEvent.pointerOver(track);
  expect(gallery).toHaveClass('is-showing-controls');
  expect(previous).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(next);
  expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 300 }));
  track.scrollLeft = 300;
  await act(async () => { fireEvent.scroll(track); });
  expect(signExtraPhoto).toHaveBeenCalledWith('owner/extra.jpg');
  expect(screen.getByText('2/2')).toBeInTheDocument();
  expect(gallery).toHaveClass('is-showing-controls');
  expect(next).toHaveAttribute('aria-disabled', 'true');
  expect(container.querySelector('.bw-post-gallery-dots .is-active')).toBe(
    container.querySelector('.bw-post-gallery-dots span:last-child'),
  );
  fireEvent.click(screen.getByRole('button', { name: 'common.viewPhoto' }));
  expect(open).toHaveBeenCalledWith('/extras.jpg');

  act(() => { vi.advanceTimersByTime(1400); });
  expect(gallery).not.toHaveClass('is-showing-controls');
  expect(container.querySelectorAll('.bw-post-gallery-dots span')).toHaveLength(2);
  fireEvent.click(previous);
  expect(gallery).toHaveClass('is-showing-controls');
  expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 0 }));
  scrollTo.mockClear();
  fireEvent.keyDown(previous, { key: 'ArrowLeft' });
  expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 0 }));
  track.scrollLeft = 0;
  fireEvent.scroll(track);
  expect(screen.getByText('1/2')).toBeInTheDocument();
  expect(gallery).toHaveClass('is-showing-controls');
});
