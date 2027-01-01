import { useSyncExternalStore } from 'react';

export type PhotoLocationPreference = 'ask' | 'enabled' | 'disabled';
const prefix = 'bw.photoLocation.';
const changed = 'bw:photo-location-preference';
const inMemory = new Map<string, PhotoLocationPreference>();

export function getPhotoLocationPreference(userId: string): PhotoLocationPreference {
  try {
    const saved = localStorage.getItem(prefix + userId);
    if (saved === 'enabled' || saved === 'disabled' || saved === 'ask') return saved;
  } catch { /* Storage can be unavailable in private browsing. */ }
  return inMemory.get(userId) ?? 'ask';
}

export function setPhotoLocationPreference(userId: string, value: PhotoLocationPreference) {
  inMemory.set(userId, value);
  try { localStorage.setItem(prefix + userId, value); } catch { /* Keep the choice for this session. */ }
  window.dispatchEvent(new Event(changed));
}

function subscribe(listener: () => void) {
  window.addEventListener(changed, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(changed, listener);
    window.removeEventListener('storage', listener);
  };
}

export function usePhotoLocationPreference(userId: string) {
  return useSyncExternalStore(subscribe, () => getPhotoLocationPreference(userId), () => 'ask' as const);
}
