export async function captureWrappedSummary(page: HTMLElement): Promise<Blob> {
  const { default: html2canvas } = await import('html2canvas');
  const { width, height } = page.getBoundingClientRect();
  const canvas = await html2canvas(page, {
    useCORS: true,
    logging: false,
    imageTimeout: 5000,
    scale: Math.min(3, 2160 / Math.max(width, height)),
    onclone(document, clone) {
      clone.style.width = `${width}px`;
      clone.style.height = `${height}px`;
      const style = document.createElement('style');
      style.textContent = '.bw-wrapped-page *, .bw-wrapped-page *::before, .bw-wrapped-page *::after { animation: none !important; transition: none !important; }';
      document.head.append(style);
    },
  });

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Unable to capture Wrapped'));
    }, 'image/png');
  });
}
