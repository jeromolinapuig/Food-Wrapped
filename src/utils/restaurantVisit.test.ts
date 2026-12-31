import { describe, expect, it, vi } from 'vitest';
vi.mock('../lib/supabaseClient', () => ({ supabase: {} }));
import { EMPTY_VISIT, closestPhotoPlace, visitFromPlace, visitPayload, type CatalogPlace } from './restaurantVisit';
const place: CatalogPlace = { id: 'example', name: 'Test Venue', city: 'Madrid', country_code: 'ES', address: 'Test address', latitude: 40.4, longitude: -3.7, category: 'restaurant' };
describe('restaurant visits', () => {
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
  it('rejects far or ambiguous matches', () => {
    expect(closestPhotoPlace([place], { latitude: 40, longitude: -3.7 }, false)).toBeNull();
    expect(closestPhotoPlace([place, { ...place, id: 'other' }], place, false)).toBeNull();
  });
});
