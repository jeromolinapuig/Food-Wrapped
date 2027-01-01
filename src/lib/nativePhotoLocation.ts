import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { getPhotoLocationPreference, setPhotoLocationPreference } from './photoLocationPreference';

type PhotoResult = { cancelled: true } | { uri: string; cachePath: string; name: string; mimeType: string };
interface PhotoLocationPlugin {
  checkPhotoAccess(): Promise<{ granted: boolean }>;
  requestPhotoAccess(): Promise<{ granted: boolean }>;
  pickPhoto(options: { original: boolean; document: boolean }): Promise<PhotoResult>;
}

const PhotoLocation = registerPlugin<PhotoLocationPlugin>('PhotoLocation');

export const isNativeAndroidPhotoPicker = () =>
  Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('PhotoLocation');

export const isAndroidPhotoDevice = () =>
  Capacitor.getPlatform() === 'android' || /Android/i.test(navigator.userAgent);

export async function resolveNativePhotoAccess(userId: string): Promise<boolean> {
  const preference = getPhotoLocationPreference(userId);
  if (preference === 'disabled') return false;
  let { granted } = await PhotoLocation.checkPhotoAccess();
  if (!granted && preference === 'ask') {
    ({ granted } = await PhotoLocation.requestPhotoAccess());
  }
  // An explicit switch-on permits another request; revocation/denial does not cause repeated prompts.
  setPhotoLocationPreference(userId, granted ? 'enabled' : 'disabled');
  return granted;
}

export async function pickNativeRestaurantPhoto(userId: string, document = false): Promise<File | null> {
  let original = false;
  try {
    original = await resolveNativePhotoAccess(userId);
  } catch {
    // Permission APIs may be unavailable on some devices. Keep selecting photos possible.
    setPhotoLocationPreference(userId, 'disabled');
  }
  const result = await PhotoLocation.pickPhoto({ original, document });
  if ('cancelled' in result) return null;
  try {
    const response = await fetch(Capacitor.convertFileSrc(result.uri));
    if (!response.ok) throw new Error('Photo unavailable');
    const blob = await response.blob();
    return new File([blob], result.name, { type: result.mimeType });
  } finally {
    await Filesystem.deleteFile({ path: result.cachePath, directory: Directory.Cache }).catch(() => {});
  }
}
