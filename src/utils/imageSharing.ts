import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share, type ShareOptions } from '@capacitor/share';
import { isNativeApp } from '../lib/platform';

const SHARE_CACHE_PATH = 'share-images';
const SHARE_CACHE_MAX_AGE = 24 * 60 * 60 * 1000;

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === 'string' && result.includes(',')) {
        resolve(result.slice(result.indexOf(',') + 1));
      } else {
        reject(new Error('Unable to encode share image'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read share image'));
    reader.onabort = () => reject(new DOMException('Image read aborted', 'AbortError'));
    reader.readAsDataURL(blob);
  });
}

function isNativeShareCancelled(error: unknown) {
  // Both Capacitor Share native implementations reject with this message on dismissal.
  return typeof error === 'object' && error !== null && 'message' in error &&
    error.message === 'Share canceled';
}

export async function shareNativeContent(options: ShareOptions) {
  try {
    await Share.share(options);
  } catch (error) {
    if (!isNativeShareCancelled(error)) throw error;
  }
}

async function pruneShareCache(now: number) {
  try {
    const { files } = await Filesystem.readdir({ directory: Directory.Cache, path: SHARE_CACHE_PATH });
    await Promise.all(files.filter(({ name, type }) => {
      const timestamp = Number(name.split('-')[0]);
      return type === 'directory' && /^\d+-[a-f0-9]+$/.test(name) && now - timestamp > SHARE_CACHE_MAX_AGE;
    }).map(({ name }) => Filesystem.rmdir({
      directory: Directory.Cache, path: `${SHARE_CACHE_PATH}/${name}`, recursive: true,
    }).catch(() => undefined)));
  } catch {
    // Cleanup is best effort. Never delete an image immediately after opening the share sheet:
    // receiving apps can read the shared file asynchronously.
  }
}

export async function shareImageFile(blob: Blob, fileName: string) {
  if (isNativeApp()) {
    const now = Date.now();
    const nonce = Array.from(crypto.getRandomValues(new Uint32Array(2)), (value) => value.toString(16).padStart(8, '0')).join('');
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '-').replace(/^\.+/, '') || 'image.png';
    const { uri } = await Filesystem.writeFile({
      directory: Directory.Cache,
      path: `${SHARE_CACHE_PATH}/${now}-${nonce}/${safeName}`,
      data: await blobToBase64(blob),
      recursive: true,
    });

    void pruneShareCache(now);
    await shareNativeContent({ files: [uri], title: fileName });
    return true;
  }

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
