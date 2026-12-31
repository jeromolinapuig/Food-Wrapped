import { supabase } from '../lib/supabaseClient';

export type RestaurantVisit = {
  is_delivery: boolean | null;
  restaurant_place_id: string | null;
  restaurant_city: string | null;
  restaurant_country_code: string | null;
};
export const EMPTY_VISIT: RestaurantVisit = {
  is_delivery: null,
  restaurant_place_id: null,
  restaurant_city: null,
  restaurant_country_code: null,
};
export const VISIT_SELECT = 'is_delivery,restaurant_place_id,restaurant_city,restaurant_country_code';

export type CatalogPlace = {
  id: string;
  name: string;
  city: string | null;
  country_code: string | null;
  address: string | null;
  latitude: number;
  longitude: number;
  category: string | null;
};

export type PhotoLocation = { latitude: number; longitude: number };

export function visitPayload(source: string | null, visit: RestaurantVisit): RestaurantVisit {
  if (source !== 'restaurant') return { ...EMPTY_VISIT };
  return {
    ...visit,
    restaurant_city: visit.restaurant_city?.trim() || null,
    restaurant_country_code: visit.restaurant_country_code || null,
  };
}

export function visitFromPlace(visit: RestaurantVisit, place: CatalogPlace): RestaurantVisit {
  return {
    ...visit,
    restaurant_place_id: place.id,
    restaurant_city: place.city,
    restaurant_country_code: place.country_code,
  };
}

export async function loadEntryVisit(entryId?: string) {
  const request = supabase.from('entries').select(VISIT_SELECT);
  const { data, error } = entryId
    ? await request.eq('id', entryId).maybeSingle()
    : await request.limit(0);
  if (error) throw error;
  return { ...EMPTY_VISIT, ...(Array.isArray(data) ? null : data) } as RestaurantVisit;
}

// These aliases correspond to existing canonical restaurant identities. A physical outlet's
// local name (for example バーガーキング 秋葉原昭和通り店) does not create a new chain.
const CHAIN_ALIASES = [
  { canonical: 'Burger king', names: ['Burger King', 'バーガーキング'] },
  { canonical: "McDonald's", names: ["McDonald's", "McDonald’s", 'McDonalds', 'マクドナルド'] },
  { canonical: 'Goiko', names: ['Goiko', 'Goiko Grill'] },
  { canonical: 'Popeyes', names: ['Popeyes', 'ポパイズ'] },
  { canonical: 'Hundred', names: ['Hundred Burgers', 'Hundred Burger'] },
  { canonical: 'Five Guys', names: ['Five Guys', 'ファイブガイズ'] },
  { canonical: 'KFC', names: ['KFC', 'Kentucky Fried Chicken', 'ケンタッキーフライドチキン'] },
  { canonical: 'Shake Shack', names: ['Shake Shack', 'シェイクシャック'] },
  { canonical: "Wendy's First Kitchen", names: ["Wendy's First Kitchen", 'ウェンディーズ・ファーストキッチン', 'ウェンディーズファーストキッチン'] },
];
const normalizeCatalogName = (name: string) => name.normalize('NFKC').toLocaleLowerCase().replace(/[’‘]/g, "'");
function matchingChain(name: string) {
  const normalized = normalizeCatalogName(name).trim();
  return CHAIN_ALIASES.find(chain => normalized === normalizeCatalogName(chain.canonical) || chain.names.some(alias => {
    const prefix = normalizeCatalogName(alias);
    if (normalized === prefix) return true;
    if (/[^\x00-\x7F]/.test(prefix.replace(/[’‘]/g, "'"))) return normalized.startsWith(prefix);
    return normalized.startsWith(prefix) && /^[\s\-–—(（・]/.test(normalized.slice(prefix.length));
  }));
}
export function canonicalCatalogRestaurantName(name: string): string {
  return matchingChain(name)?.canonical ?? name;
}
const BURGER_CATEGORY = 'burger_restaurant';
const FAST_FOOD_CATEGORY = 'fast_food_restaurant';
const PREFERRED_CATEGORIES = [BURGER_CATEGORY, FAST_FOOD_CATEGORY];

// These are the actual Overture primary categories stored in the catalogue.
// A generic/"unknown" restaurant is still a valid result, just lower priority.
export function restaurantSuggestionPriority(place: CatalogPlace): number {
  if (place.category === BURGER_CATEGORY) return 0;
  if (place.category === FAST_FOOD_CATEGORY) return 1;
  return 2;
}

export function rankCatalogSuggestions(places: CatalogPlace[], name: string): CatalogPlace[] {
  const term = normalizeCatalogName(name).trim();
  const exact = (place: CatalogPlace) => Number(normalizeCatalogName(place.name).trim() !== term);
  return [...places].sort((a, b) => exact(a) - exact(b) ||
    restaurantSuggestionPriority(a) - restaurantSuggestionPriority(b) ||
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export async function findCatalogPlaces(name: string, city?: string | null, country?: string | null): Promise<CatalogPlace[]> {
  const term = name.trim().replace(/[%_\\]/g, ' ');
  if (term.length < 2) return [];
  const terms = [...new Set([term, ...(matchingChain(name)?.names ?? [])])];
  // Use typed filter methods instead of building PostgREST OR expressions from input.
  const results = await Promise.all(terms.map(async searchTerm => {
    const buildQuery = () => {
      let query = supabase.from('restaurant_catalog_places')
        .select('id,name,city,country_code,address,latitude,longitude,category')
        .ilike('name', `%${searchTerm}%`);
      if (city?.trim()) query = query.ilike('city', `%${city.trim().replace(/[%_\\]/g, ' ')}%`);
      if (country) query = query.eq('country_code', country);
      return query;
    };
    const limit = 80;
    const { data, error } = await buildQuery().order('name').limit(limit);
    if (error) throw error;
    const general = (data ?? []) as CatalogPlace[];
    // Only broaden a capped search when the alphabetical page might have hidden
    // preferred venues. Keep the general page (including exact non-burger matches).
    if (general.length < limit || general.filter(p => p.category === BURGER_CATEGORY).length >= 8) return general;
    try {
      const preferred = await buildQuery().in('category', PREFERRED_CATEGORIES)
        .order('category').order('name').limit(limit);
      if (!preferred.error) return [...general, ...((preferred.data ?? []) as CatalogPlace[])];
    } catch { /* General name matches remain available if the additional lookup fails. */ }
    return general;
  }));
  return rankCatalogSuggestions([...new Map(results.flat().map(place => [place.id, place])).values()], name);
}

// Only a fixed, padded geographic cell is transmitted, not original EXIF GPS.
// In our Spanish/Japanese coverage cells are several square kilometers.
export function photoSearchBounds(location: PhotoLocation) {
  const size = 0.025;
  const padding = 0.0125;
  const south = Math.floor(location.latitude / size) * size;
  const west = Math.floor(location.longitude / size) * size;
  const round = (n: number) => Number(n.toFixed(5));
  return { south: round(south - padding), north: round(south + size + padding),
    west: round(west - padding), east: round(west + size + padding) };
}

export async function findNearbyPhotoPlaces(location: PhotoLocation): Promise<CatalogPlace[]> {
  const bounds = photoSearchBounds(location);
  const pageSize = 1000;
  const places: CatalogPlace[] = [];
  // Page explicitly: PostgREST commonly caps responses at 1,000 rows.
  for (let page = 0; page < 10; page++) {
    const { data, error } = await supabase.from('restaurant_catalog_places')
      .select('id,name,city,country_code,address,latitude,longitude,category')
      .gte('latitude', bounds.south).lt('latitude', bounds.north)
      .gte('longitude', bounds.west).lt('longitude', bounds.east)
      .order('id').range(page * pageSize, (page + 1) * pageSize - 1);
    if (error) throw error;
    const batch = (data ?? []) as CatalogPlace[];
    places.push(...batch);
    if (batch.length < pageSize) return places;
  }
  // An incomplete search cannot safely infer which locality is nearest.
  throw new Error('Nearby catalog area exceeds the result limit');
}

export function nearbyPhotoSuggestions(places: CatalogPlace[], location: PhotoLocation | null, delivery: boolean | null): CatalogPlace[] {
  if (!location || delivery !== false) return [];
  return places.map(place => ({ place, distance: distanceMetres(location, place) }))
    .filter(x => x.distance <= 350)
    .sort((a, b) => restaurantSuggestionPriority(a.place) - restaurantSuggestionPriority(b.place) ||
      a.distance - b.distance || a.place.id.localeCompare(b.place.id))
    .slice(0, 6).map(x => x.place);
}

/** Infer locality from nearby public catalog records, not from an arbitrary distant venue. */
const normalizeLocality = (city: string | null) => city?.trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase();
export function inferPhotoLocality(places: CatalogPlace[], location: PhotoLocation): Pick<RestaurantVisit, 'restaurant_city' | 'restaurant_country_code'> | null {
  const ranked = places.map(place => ({ place, distance: distanceMetres(location, place) }))
    .filter(x => x.distance <= 850 && x.place.country_code)
    .sort((a, b) => a.distance - b.distance);
  const first = ranked[0];
  if (!first) return null;
  const country = first.place.country_code;
  if (ranked.some(x => x.distance <= first.distance + 150 && x.place.country_code !== country)) return null;
  const withCity = ranked.filter(x => x.place.country_code === country && x.place.city);
  const nearest = withCity[0];
  const ambiguous = nearest && withCity.some(x => x.distance <= nearest.distance + 150 &&
    normalizeLocality(x.place.city) !== normalizeLocality(nearest.place.city));
  return { restaurant_city: nearest && !ambiguous ? nearest.place.city : null, restaurant_country_code: country };
}

export function distanceMetres(a: PhotoLocation, b: PhotoLocation): number {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLon = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function closestPhotoPlace(places: CatalogPlace[], location: PhotoLocation | null, delivery: boolean | null): CatalogPlace | null {
  if (!location || delivery !== false) return null;
  const candidates = places.map(place => ({ place, distance: distanceMetres(location, place) }))
    .filter(x => x.distance <= 150).sort((a, b) => a.distance - b.distance);
  // An ambiguous nearby match is not a recommendation.
  if (!candidates.length || (candidates[1] && candidates[1].distance - candidates[0].distance < 30)) return null;
  return candidates[0].place;
}

export const COUNTRY_CODES = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
