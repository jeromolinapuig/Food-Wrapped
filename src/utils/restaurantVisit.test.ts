import { describe, expect, it, vi } from 'vitest';
const fromMock = vi.hoisted(() => vi.fn());
vi.mock('../lib/supabaseClient', () => ({ supabase: { from: fromMock } }));
import { EMPTY_VISIT, canonicalCatalogRestaurantName, closestPhotoPlace, visitFromPlace, visitPayload, photoSearchBounds, nearbyPhotoSuggestions, inferPhotoLocality, rankCatalogSuggestions, findCatalogPlaces, type CatalogPlace } from './restaurantVisit';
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
  it('prioritizes burger and fast-food categories in nearby suggestions without expanding the GPS radius', () => {
    const location = { latitude: 40.4, longitude: -3.7 };
    const nearby = [
      { ...place, id: 'general', name: 'Italian Restaurant' },
      { ...place, id: 'burger-far', category: 'burger_restaurant', latitude: 40.402 },
      { ...place, id: 'fast', category: 'fast_food_restaurant', latitude: 40.4001 },
      { ...place, id: 'burger-near', category: 'burger_restaurant', latitude: 40.401 },
      { ...place, id: 'outside-radius', category: 'burger_restaurant', latitude: 40.41 },
      { ...place, id: 'unknown', category: null, latitude: 40.4002 },
    ];
    expect(nearbyPhotoSuggestions(nearby, location, false).map(p => p.id))
      .toEqual(['burger-near', 'burger-far', 'fast', 'general', 'unknown']);
    expect(nearbyPhotoSuggestions([nearby[0]], location, false)).toEqual([nearby[0]]);
  });

  it('keeps exact typed names first and prioritizes burger/fast-food matches over other cuisines', () => {
    const matches = [
      { ...place, id: 'other', name: 'Casa A' },
      { ...place, id: 'exact', name: 'Casa', category: 'italian_restaurant' },
      { ...place, id: 'fast', name: 'Casa Fast Food', category: 'fast_food_restaurant' },
      { ...place, id: 'burger', name: 'Casa Burger', category: 'burger_restaurant' },
    ];
    expect(rankCatalogSuggestions(matches, 'casa').map(p => p.id)).toEqual(['exact', 'burger', 'fast', 'other']);
    expect(matches.map(p => p.id)).toEqual(['other', 'exact', 'fast', 'burger']);
  });

  it('recovers relevant preferred matches beyond the capped alphabetical page without excluding the original page', async () => {
    const general = Array.from({ length: 80 }, (_, i) => ({ ...place, id: 'other-' + i, name: 'Casa ' + i }));
    const burger = { ...place, id: 'burger-later', name: 'Casa Z Burger', category: 'burger_restaurant' };
    const queryFor = (data: CatalogPlace[]) => {
      const q = { select: vi.fn(() => q), ilike: vi.fn(() => q), eq: vi.fn(() => q), in: vi.fn(() => q),
        order: vi.fn(() => q), limit: vi.fn(async () => ({ data, error: null })) };
      return q;
    };
    const generalQuery = queryFor(general);
    const preferredQuery = queryFor([burger]);
    fromMock.mockReset().mockReturnValueOnce(generalQuery).mockReturnValueOnce(preferredQuery);
    const results = await findCatalogPlaces('Casa', 'Madrid', 'ES');
    expect(results[0]).toEqual(burger);
    expect(results).toHaveLength(81);
    expect(preferredQuery.in).toHaveBeenCalledWith('category', ['burger_restaurant', 'fast_food_restaurant']);
    expect(preferredQuery.ilike).toHaveBeenCalledWith('name', '%Casa%');
    expect(preferredQuery.ilike).toHaveBeenCalledWith('city', '%Madrid%');
    expect(preferredQuery.eq).toHaveBeenCalledWith('country_code', 'ES');
  });

  it('rejects far or ambiguous matches', () => {
    expect(closestPhotoPlace([place], { latitude: 40, longitude: -3.7 }, false)).toBeNull();
    expect(closestPhotoPlace([place, { ...place, id: 'other' }], place, false)).toBeNull();
  });
});
