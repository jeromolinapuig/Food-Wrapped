import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import type { MapView } from './restaurantMap';

export type MapLocationResult =
  | { status: 'located'; view: MapView }
  | { status: 'denied' | 'unavailable' };

const OPTIONS = { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 };

// The picker needs a nearby area, not precise tracking. Reduce even precise browser
// coordinates to a roughly 500 m grid; only the rounded map view leaves this helper.
export function deviceMapView(coords: { latitude: number; longitude: number; accuracy: number }): MapView | null {
  const { latitude, longitude, accuracy } = coords;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 85 || Math.abs(longitude) > 180) return null;
  const round = (n: number) => Number((Math.round(n * 200) / 200).toFixed(3));
  const zoom = !Number.isFinite(accuracy) || accuracy > 1000 ? 13 : accuracy > 300 ? 14 : 15;
  return { center: [round(longitude), round(latitude)], zoom };
}

function locationResult(coords: { latitude: number; longitude: number; accuracy: number }): MapLocationResult {
  const view = deviceMapView(coords);
  return view ? { status: 'located', view } : { status: 'unavailable' };
}

// Single foreground lookup, no watch, background access, persistence or account data.
export async function requestMapLocation(manual = false): Promise<MapLocationResult> {
  try {
    if (Capacitor.isNativePlatform()) {
      let permission = await Geolocation.checkPermissions();
      const state = permission.coarseLocation ?? permission.location;
      if (state !== 'granted') {
        if (state === 'denied' || (state === 'prompt-with-rationale' && !manual)) return { status: 'denied' };
        permission = await Geolocation.requestPermissions({ permissions: ['coarseLocation'] });
        if ((permission.coarseLocation ?? permission.location) !== 'granted') return { status: 'denied' };
      }
      const result = await Geolocation.getCurrentPosition(OPTIONS);
      return locationResult(result.coords);
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) return { status: 'unavailable' };
    return await new Promise<MapLocationResult>(resolve => {
      navigator.geolocation.getCurrentPosition(
        position => resolve(locationResult(position.coords)),
        error => resolve({ status: error.code === 1 ? 'denied' : 'unavailable' }),
        OPTIONS,
      );
    });
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
    return { status: code === 'OS-PLUG-GLOC-0003' || code === 'OS-PLUG-GLOC-0008' ? 'denied' : 'unavailable' };
  }
}
