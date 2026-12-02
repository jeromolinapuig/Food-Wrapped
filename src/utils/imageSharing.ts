export async function shareImageFile(blob: Blob, fileName: string) {
  if (!navigator.share || !navigator.canShare) return false;
  const file = new File([blob], fileName, { type: 'image/png' });
  if (!navigator.canShare({ files: [file] })) return false;
  await navigator.share({ files: [file], title: fileName });
  return true;
}

export function downloadImageFile(blob: Blob, fileName: string) {
  const link = document.createElement('a');
  const objectUrl = URL.createObjectURL(blob);
  link.href = objectUrl;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}
