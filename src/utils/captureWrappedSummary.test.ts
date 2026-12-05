import html2canvas from 'html2canvas';
import { expect, it, vi } from 'vitest';
import { captureWrappedSummary } from './captureWrappedSummary';

vi.mock('html2canvas', () => ({ default: vi.fn() }));

it('exports a fixed 1080 × 1920 PNG for both portrait and landscape previews', async () => {
  const png = new Blob(['image'], { type: 'image/png' });
  const canvas = document.createElement('canvas');
  const toBlob = vi.spyOn(canvas, 'toBlob').mockImplementation((callback) => callback(png));
  const capture = vi.mocked(html2canvas).mockResolvedValue(canvas);
  const page = document.createElement('main');

  for (const [width, height] of [[390, 844], [844, 390]]) {
    page.style.width = `${width}px`;
    page.style.height = `${height}px`;

    await expect(captureWrappedSummary(page)).resolves.toBe(png);
    expect(capture).toHaveBeenLastCalledWith(page, expect.objectContaining({
      windowWidth: 540,
      windowHeight: 960,
      width: 540,
      height: 960,
      scale: 2,
    }));
    expect(toBlob).toHaveBeenLastCalledWith(expect.any(Function), 'image/png');
  }
});
