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
export async function findCatalogPlaces(name: string, city?: string | null, country?: string | null): Promise<CatalogPlace[]> {
  const term = name.trim().replace(/[%_\\]/g, ' ');
  if (term.length < 2) return [];
  const terms = [...new Set([term, ...(matchingChain(name)?.names ?? [])])];
  // Use typed filter methods instead of building PostgREST OR expressions from input.
  const results = await Promise.all(terms.map(async searchTerm => {
    let query = supabase.from('restaurant_catalog_places')
      .select('id,name,city,country_code,address,latitude,longitude,category')
      .ilike('name', `%${searchTerm}%`);
    if (city?.trim()) query = query.ilike('city', `%${city.trim().replace(/[%_\\]/g, ' ')}%`);
    if (country) query = query.eq('country_code', country);
    const { data, error } = await query.order('name').limit(80);
    if (error) throw error;
    return (data ?? []) as CatalogPlace[];
  }));
  return [...new Map(results.flat().map(place => [place.id, place])).values()];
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
