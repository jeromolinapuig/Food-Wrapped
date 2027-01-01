import type { RestaurantVisit } from '../../utils/restaurantVisit';

export type RegistrationSeed = {
  restaurant: { id: string; name: string };
  burger: { id: string; name: string; meat_type: 'beef' | 'chicken' | 'vegan' | 'other' | null };
  datetime: string;
  price: number | null;
  currency: string;
  visit: RestaurantVisit;
};
