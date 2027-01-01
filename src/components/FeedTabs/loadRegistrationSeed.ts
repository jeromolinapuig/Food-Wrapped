import { supabase } from '../../lib/supabaseClient';
import { whereNotDeleted } from '../../lib/whereNotDeleted';
import { VISIT_SELECT } from '../../utils/restaurantVisit';
import type { RegistrationSeed } from '../AddEntryModal/registrationSeed';

const CURRENCIES = ['EUR', 'USD', 'GBP', 'AED', 'THB', 'JPY'];

// Re-read only the fields needed to create an independent post. RLS decides
// whether the viewer still has access; a cached feed card is not authorization.
export async function loadRegistrationSeed(entryId: string, viewerId: string): Promise<RegistrationSeed | null> {
  const { data, error } = await whereNotDeleted(supabase.from('entries')
    .select(`id,user_id,is_burger,burger_origin,datetime,price,currency,restaurant_id,burger_id,meat_type,restaurants(name),burgers(name,meat_type),${VISIT_SELECT}`)
    .eq('id', entryId)).maybeSingle();
  if (error) throw error;
  const row = data as unknown as {
    user_id: string; is_burger: boolean; burger_origin: string | null;
    datetime: string; price: number | null; currency: string | null;
    restaurant_id: string | null; burger_id: string | null;
    meat_type: RegistrationSeed['burger']['meat_type'];
    restaurants: { name: string | null } | null;
    burgers: { name: string | null; meat_type: RegistrationSeed['burger']['meat_type'] } | null;
  } & RegistrationSeed['visit'] | null;
  if (!row || row.user_id === viewerId || !row.is_burger || row.burger_origin === 'homemade' ||
      !row.restaurant_id || !row.burger_id || !row.restaurants?.name || !row.burgers?.name ||
      !Number.isFinite(new Date(row.datetime).getTime())) return null;
  const currency = row.currency ?? 'EUR'; // Legacy feed entries use EUR.
  if (!CURRENCIES.includes(currency)) return null;
  return {
    restaurant: { id: row.restaurant_id, name: row.restaurants.name },
    burger: { id: row.burger_id, name: row.burgers.name, meat_type: row.burgers.meat_type ?? row.meat_type },
    datetime: row.datetime,
    price: row.price,
    currency,
    visit: {
      is_delivery: row.is_delivery,
      restaurant_place_id: row.restaurant_place_id,
      restaurant_city: row.restaurant_city,
      restaurant_country_code: row.restaurant_country_code,
    },
  };
}
