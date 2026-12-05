const STORY_WIDTH = 540;
const STORY_HEIGHT = 960;
const STORY_SCALE = 2;

export async function captureWrappedSummary(page: HTMLElement): Promise<Blob> {
  const { default: html2canvas } = await import('html2canvas');
  const canvas = await html2canvas(page, {
    useCORS: true,
    logging: false,
    imageTimeout: 5000,
    windowWidth: STORY_WIDTH,
    windowHeight: STORY_HEIGHT,
    width: STORY_WIDTH,
    height: STORY_HEIGHT,
    scrollX: 0,
    scrollY: 0,
    scale: STORY_SCALE,
    onclone(document, clone) {
      clone.style.width = `${STORY_WIDTH}px`;
      clone.style.height = `${STORY_HEIGHT}px`;
      clone.style.padding = '90px 30px';
      const style = document.createElement('style');
      style.textContent = '.bw-wrapped-page *, .bw-wrapped-page *::before, .bw-wrapped-page *::after { animation: none !important; transition: none !important; }';
      document.head.append(style);

      // html2canvas copies SVG dimensions from the live viewport before laying out the clone.
      const year = clone.querySelector<SVGSVGElement>('.bw-wrapped-summary-year svg');
      year?.style.removeProperty('width');
      year?.style.removeProperty('height');
      year?.style.removeProperty('inline-size');
      year?.style.removeProperty('block-size');

      const stage = clone.querySelector<HTMLElement>('.bw-wrapped-stage');
      const slide = stage?.querySelector<HTMLElement>('.bw-wrapped-slide');
      if (stage && slide?.offsetHeight) {
        const scale = Math.min(1, stage.clientHeight / slide.offsetHeight);
        stage.style.setProperty('--bw-wrapped-story-scale', String(scale));
      }
    },
  });

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Unable to capture Wrapped'));
    }, 'image/png');
  });
}
