import { describe, expect, it, vi } from 'vitest';
vi.mock('../lib/supabaseClient', () => ({ supabase: {} }));
import { EMPTY_VISIT, canonicalCatalogRestaurantName, closestPhotoPlace, visitFromPlace, visitPayload, photoSearchBounds, nearbyPhotoSuggestions, inferPhotoLocality, type CatalogPlace } from './restaurantVisit';
const place: CatalogPlace = { id: 'example', name: 'Test Venue', city: 'Madrid', country_code: 'ES', address: 'Test address', latitude: 40.4, longitude: -3.7, category: 'restaurant' };
describe('restaurant visits', () => {
  it('uses the existing chain identity across different venue languages and branch names', () => {
    expect(canonicalCatalogRestaurantName('バーガーキング 秋葉原昭和通り店')).toBe('Burger king');
    expect(canonicalCatalogRestaurantName('マクドナルド渋谷店')).toBe("McDonald's");
    expect(canonicalCatalogRestaurantName('Goiko Grill Madrid')).toBe('Goiko');
    expect(canonicalCatalogRestaurantName('Burger Kingdom')).toBe('Burger Kingdom');
    expect(canonicalCatalogRestaurantName('Hundred Burgers')).toBe('Hundred');
    expect(canonicalCatalogRestaurantName('Hundred Years Cafe')).toBe('Hundred Years Cafe');
  });
  it('preserves unknown legacy delivery and saves no location by default', () => {
    expect(visitPayload('restaurant', EMPTY_VISIT)).toEqual(EMPTY_VISIT);
  });
  it('stores the catalog venue or manually entered locality, and clears homemade visits', () => {
    const visit = visitFromPlace({ ...EMPTY_VISIT, is_delivery: false }, place);
    expect(visitPayload('restaurant', visit)).toEqual({ is_delivery: false, restaurant_place_id: 'example', restaurant_city: 'Madrid', restaurant_country_code: 'ES' });
    expect(visitPayload('homemade', visit)).toEqual(EMPTY_VISIT);
    expect(visitPayload('restaurant', { ...EMPTY_VISIT, restaurant_city: ' Tokyo ', restaurant_country_code: 'JP' }).restaurant_city).toBe('Tokyo');
  });
  it('never suggests a location for delivery or unknown delivery status', () => {
    expect(closestPhotoPlace([place], place, true)).toBeNull();
    expect(closestPhotoPlace([place], place, null)).toBeNull();
    expect(closestPhotoPlace([place], null, false)).toBeNull();
    expect(closestPhotoPlace([place], place, false)).toEqual(place);
  });
  it('looks up the same coarse tile for different GPS points within it', () => {
    expect(photoSearchBounds({ latitude: 37.991, longitude: -1.132 })).toEqual(photoSearchBounds({ latitude: 37.999, longitude: -1.129 }));
    expect(photoSearchBounds({ latitude: 37.991, longitude: -1.132 })).toEqual({ south: 37.9625, north: 38.0125, west: -1.1625, east: -1.1125 });
  });
  it('ranks nearby places without a typed name and infers an editable locality', () => {
    const near = { ...place, id: 'near', latitude: 37.9901, longitude: -1.13, city: 'Murcia' };
    const close = { ...near, id: 'close', latitude: 37.99 };
    const location = { latitude: 37.99, longitude: -1.13 };
    expect(nearbyPhotoSuggestions([near, place, close], location, false).map(p => p.id)).toEqual(['close', 'near']);
    expect(nearbyPhotoSuggestions([near], location, true)).toEqual([]);
    expect(inferPhotoLocality([place, near], location)).toEqual({ restaurant_city: 'Murcia', restaurant_country_code: 'ES' });
    expect(inferPhotoLocality([place], location)).toBeNull();
    expect(inferPhotoLocality([near, { ...close, city: 'Other municipality' }], location)).toEqual({ restaurant_city: null, restaurant_country_code: 'ES' });
    expect(inferPhotoLocality([near, { ...close, country_code: 'PT' }], location)).toBeNull();
  });
  it('rejects far or ambiguous matches', () => {
    expect(closestPhotoPlace([place], { latitude: 40, longitude: -3.7 }, false)).toBeNull();
    expect(closestPhotoPlace([place, { ...place, id: 'other' }], place, false)).toBeNull();
  });
});
