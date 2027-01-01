import { supabase } from '../lib/supabaseClient';
import { photoSearchBounds, restaurantSuggestionPriority, rankCatalogSuggestions, type CatalogPlace, type PhotoLocation } from './restaurantVisit';
import type { FeatureCollection, Point } from 'geojson';

export const MAP_PLACE_LIMIT = 400;
const FIELDS = 'id,name,city,country_code,address,latitude,longitude,category';
export type MapBounds = { south: number; north: number; west: number; east: number };
export type MapView = { center: [number, number]; zoom: number };

// Do not give the tile provider a camera centered on original EXIF GPS.
export function initialMapView(photo: PhotoLocation | null, country?: string | null): MapView {
  if (photo) {
    const b = photoSearchBounds(photo);
    return { center: [(b.west + b.east) / 2, (b.south + b.north) / 2], zoom: 14 };
  }
  return country === 'JP' ? { center: [139.69, 35.68], zoom: 12 } : { center: [-3.7, 40.4], zoom: 5.2 };
}

export function visibleMapBounds(b: MapBounds, zoom: number): MapBounds | null {
  if (zoom < 13 || !Object.values(b).every(Number.isFinite) || b.east <= b.west || b.north <= b.south ||
      b.east - b.west > 0.18 || b.north - b.south > 0.18) return null;
  const down = (n: number) => Number((Math.floor(n * 200) / 200).toFixed(3));
  const up = (n: number) => Number((Math.ceil(n * 200) / 200).toFixed(3));
  return { south: down(b.south), north: up(b.north), west: down(b.west), east: up(b.east) };
}

export async function findMapPlaces(b: MapBounds): Promise<{ places: CatalogPlace[]; truncated: boolean }> {
  const query = () => supabase.from('restaurant_catalog_places').select(FIELDS)
    .gte('latitude', b.south).lt('latitude', b.north)
    .gte('longitude', b.west).lt('longitude', b.east);
  const { data, error } = await query().order('id').limit(MAP_PLACE_LIMIT + 1);
  if (error) throw error;
  const general = (data ?? []) as CatalogPlace[];
  if (general.length <= MAP_PLACE_LIMIT) return { places: general, truncated: false };
  // In dense areas preserve preferred venues before filling the sample with others.
  const preferred = await query().in('category', ['burger_restaurant', 'fast_food_restaurant'])
    .order('category').order('id').limit(MAP_PLACE_LIMIT);
  const combined = [...new Map([...(preferred.error ? [] : preferred.data ?? []) as CatalogPlace[], ...general]
    .map(p => [p.id, p])).values()];
  return { places: combined.sort((a, b) => restaurantSuggestionPriority(a) - restaurantSuggestionPriority(b)).slice(0, MAP_PLACE_LIMIT), truncated: true };
}

export async function findMapNames(name: string, b: MapBounds): Promise<CatalogPlace[]> {
  const term = name.trim().replace(/[%_\\]/g, ' ');
  if (term.length < 2) return [];
  const { data, error } = await supabase.from('restaurant_catalog_places').select(FIELDS)
    .ilike('name', `%${term}%`)
    .gte('latitude', b.south).lt('latitude', b.north)
    .gte('longitude', b.west).lt('longitude', b.east)
    .order('name').limit(80);
  if (error) throw error;
  return rankCatalogSuggestions((data ?? []) as CatalogPlace[], name);
}

export async function findMapPlace(id: string): Promise<CatalogPlace | null> {
  const { data, error } = await supabase.from('restaurant_catalog_places').select(FIELDS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data as CatalogPlace | null;
}

export async function findMapCity(name: string, country?: string | null): Promise<CatalogPlace | null> {
  const term = name.trim().replace(/[%_\\]/g, ' ');
  if (term.length < 2) return null;
  if (['tokio', 'tokyo', '東京'].includes(term.toLocaleLowerCase()) && (!country || country === 'JP')) {
    return { id: '', name: 'Tokyo', city: 'Tokyo', country_code: 'JP', address: null, longitude: 139.69, latitude: 35.68, category: null };
  }
  let query = supabase.from('restaurant_catalog_places').select(FIELDS).ilike('city', term);
  if (country) query = query.eq('country_code', country);
  const { data, error } = await query.order('id').limit(1);
  if (error) throw error;
  return (data?.[0] ?? null) as CatalogPlace | null;
}

export function mapGeoJson(places: CatalogPlace[], selected: CatalogPlace | null): FeatureCollection<Point> {
  const all = [...new Map([...places, ...(selected ? [selected] : [])].map(p => [p.id, p])).values()];
  return { type: 'FeatureCollection', features: all.filter(p => Number.isFinite(p.latitude) && Number.isFinite(p.longitude))
    .map(p => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.longitude, p.latitude] },
      properties: { id: p.id, priority: selected?.id === p.id ? 3 : 2 - restaurantSuggestionPriority(p), selected: selected?.id === p.id } })) };
}
