import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadRegistrationSeed } from './loadRegistrationSeed';

const { from, select, eq, is, maybeSingle } = vi.hoisted(() => ({
  from: vi.fn(), select: vi.fn(), eq: vi.fn(), is: vi.fn(), maybeSingle: vi.fn(),
}));
vi.mock('../../lib/supabaseClient', () => ({ supabase: { from } }));

const row = {
  user_id: 'friend', is_burger: true, burger_origin: 'restaurant',
  datetime: '2026-04-01T12:15:23.000Z', price: 0, currency: 'JPY',
  restaurant_id: 'r1', burger_id: 'b1', meat_type: 'beef',
  restaurants: { name: 'Hundred' }, burgers: { name: 'Classic', meat_type: 'beef' },
  is_delivery: false, restaurant_place_id: 'p1', restaurant_city: 'Tokyo', restaurant_country_code: 'JP',
  rating: 5, photo_url: 'private-photo', additional_notes: 'private note', extra_photo_paths: ['private-extra'],
};

beforeEach(() => {
  const query = { select, eq, is, maybeSingle };
  from.mockReturnValue(query);
  select.mockReturnValue(query);
  eq.mockReturnValue(query);
  is.mockReturnValue(query);
  maybeSingle.mockResolvedValue({ data: row, error: null });
});

describe('loadRegistrationSeed', () => {
  it('reads current authorized post data and allowlists shared fields, including free prices', async () => {
    expect(await loadRegistrationSeed('entry', 'viewer')).toEqual({
      restaurant: { id: 'r1', name: 'Hundred' },
      burger: { id: 'b1', name: 'Classic', meat_type: 'beef' },
      datetime: row.datetime, price: 0, currency: 'JPY',
      visit: { is_delivery: false, restaurant_place_id: 'p1', restaurant_city: 'Tokyo', restaurant_country_code: 'JP' },
    });
    expect(from).toHaveBeenCalledWith('entries');
    expect(eq).toHaveBeenCalledWith('id', 'entry');
    expect(is).toHaveBeenCalledWith('deleted_at', null);
    expect(select.mock.calls[0][0]).not.toMatch(/photo_url|rating|additional_notes|extra_photo_paths/);
  });
  it.each([
    null,
    { ...row, user_id: 'viewer' },
    { ...row, burger_origin: 'homemade' },
    { ...row, is_burger: false },
    { ...row, burger_id: null },
    { ...row, restaurants: null },
    { ...row, datetime: 'invalid' },
    { ...row, currency: 'XXX' },
  ])('rejects inaccessible or incompatible source %j', async data => {
    maybeSingle.mockResolvedValue({ data, error: null });
    expect(await loadRegistrationSeed('entry', 'viewer')).toBeNull();
  });
  it('preserves missing prices and the legacy EUR default', async () => {
    maybeSingle.mockResolvedValue({ data: { ...row, price: null, currency: null }, error: null });
    expect(await loadRegistrationSeed('entry', 'viewer')).toMatchObject({ price: null, currency: 'EUR' });
  });
  it('surfaces network errors instead of copying from a stale card', async () => {
    const error = new Error('offline');
    maybeSingle.mockResolvedValue({ data: null, error });
    await expect(loadRegistrationSeed('entry', 'viewer')).rejects.toBe(error);
  });
});
