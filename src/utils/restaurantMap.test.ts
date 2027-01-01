import { describe, expect, it, vi } from 'vitest';
const fromMock = vi.hoisted(() => vi.fn());
vi.mock('../lib/supabaseClient', () => ({ supabase: { from: fromMock } }));
import { findMapPlaces, initialMapView, mapGeoJson, visibleMapBounds, MAP_PLACE_LIMIT } from './restaurantMap';
import type { CatalogPlace } from './restaurantVisit';
const place: CatalogPlace = { id: 'one', name: 'Test', city: 'Murcia', country_code: 'ES', address: null, latitude: 37.99, longitude: -1.13, category: 'restaurant' };
describe('restaurant map', () => {
  it('only uses the same coarse cell center for distinct original photo GPS points', () => {
    const a = { latitude: 37.991, longitude: -1.132 };
    const b = { latitude: 37.999, longitude: -1.129 };
    expect(initialMapView(a)).toEqual(initialMapView(b));
    expect(initialMapView(a).center).not.toEqual([a.longitude, a.latitude]);
    expect(initialMapView(null, 'JP').center).toEqual([139.69, 35.68]);
  });
  it('refuses wide or low zoom queries, rounds bounds outwards', () => {
    const b = { south: 37.981, north: 38.012, west: -1.132, east: -1.101 };
    expect(visibleMapBounds(b, 12)).toBeNull();
    expect(visibleMapBounds({ ...b, east: 0 }, 14)).toBeNull();
    expect(visibleMapBounds(b, 14)).toEqual({ south: 37.98, north: 38.015, west: -1.135, east: -1.1 });
  });
  it('keeps preferred venues when a dense visible region is capped', async () => {
    const base = Array.from({ length: MAP_PLACE_LIMIT + 1 }, (_, i) => ({ ...place, id: String(i) }));
    const burger = { ...place, id: 'preferred', category: 'burger_restaurant' };
    const queryFor = (data: CatalogPlace[]) => {
      const q = { select: vi.fn(() => q), gte: vi.fn(() => q), lt: vi.fn(() => q), in: vi.fn(() => q), order: vi.fn(() => q),
        limit: vi.fn(async () => ({ data, error: null })) };
      return q;
    };
    const general = queryFor(base), preferred = queryFor([burger]);
    fromMock.mockReset().mockReturnValueOnce(general).mockReturnValueOnce(preferred);
    const result = await findMapPlaces({ south: 37.98, north: 38.015, west: -1.135, east: -1.1 });
    expect(result.truncated).toBe(true);
    expect(result.places).toHaveLength(MAP_PLACE_LIMIT);
    expect(result.places[0]).toEqual(burger);
    expect(general.gte).toHaveBeenCalledWith('latitude', 37.98);
    expect(general.lt).toHaveBeenCalledWith('longitude', -1.1);
    expect(preferred.in).toHaveBeenCalledWith('category', ['burger_restaurant', 'fast_food_restaurant']);
  });
  it('renders selected venues above preferred markers and deduplicates selected venue', () => {
    const burger = { ...place, id: 'burger', category: 'burger_restaurant' };
    const fast = { ...place, id: 'fast', category: 'fast_food_restaurant' };
    const result = mapGeoJson([place, burger, fast], place);
    expect(result.features.map(f => f.properties?.priority)).toEqual([3, 2, 1]);
    expect(result.features[0].geometry.coordinates).toEqual([-1.13, 37.99]);
    expect(result.features).toHaveLength(3);
  });
});
