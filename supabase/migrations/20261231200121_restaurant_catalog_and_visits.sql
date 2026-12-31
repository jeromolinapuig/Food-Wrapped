-- Physical venues are separate from canonical restaurants and burger rankings.
create table public.restaurant_catalog_places (
  id text primary key,
  name text not null check (length(name) between 1 and 300),
  city text,
  country_code text check (country_code ~ '^[A-Z]{2}$'),
  address text,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  category text,
  source_release text not null,
  sources jsonb not null default '[]'::jsonb,
  confidence real check (confidence between 0 and 1)
);
alter table public.restaurant_catalog_places enable row level security;
revoke all on public.restaurant_catalog_places from public, anon, authenticated;
grant select on public.restaurant_catalog_places to authenticated;
grant select, insert, update, delete on public.restaurant_catalog_places to service_role;
create policy "Authenticated users read public places"
  on public.restaurant_catalog_places for select to authenticated using (true);
create index restaurant_catalog_places_country_city_idx
  on public.restaurant_catalog_places (country_code, lower(city));

-- Existing rows deliberately stay unknown, including historic takeaway orders.
alter table public.entries
  add column is_delivery boolean,
  add column restaurant_place_id text references public.restaurant_catalog_places(id),
  add column restaurant_city text check (length(restaurant_city) <= 120),
  add column restaurant_country_code text check (restaurant_country_code ~ '^[A-Z]{2}$');
alter table public.entry_drafts
  add column is_delivery boolean,
  add column restaurant_place_id text references public.restaurant_catalog_places(id),
  add column restaurant_city text check (length(restaurant_city) <= 120),
  add column restaurant_country_code text check (restaurant_country_code ~ '^[A-Z]{2}$');

create index entries_restaurant_place_idx on public.entries (restaurant_place_id)
  where restaurant_place_id is not null;
create index entry_drafts_restaurant_place_idx on public.entry_drafts (restaurant_place_id)
  where restaurant_place_id is not null;

-- Preserve legacy clients: changing source or restaurant clears a stale link.
-- The catalog supplies authoritative city/country for explicitly selected venues.
create function public.normalize_entry_visit() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if new.burger_origin is distinct from 'restaurant' then
    new.is_delivery := null;
    new.restaurant_place_id := null;
    new.restaurant_city := null;
    new.restaurant_country_code := null;
  elsif tg_op = 'UPDATE' then
    if new.restaurant_id is distinct from old.restaurant_id
      and new.restaurant_place_id is not distinct from old.restaurant_place_id
      and new.restaurant_city is not distinct from old.restaurant_city
      and new.restaurant_country_code is not distinct from old.restaurant_country_code then
      new.restaurant_place_id := null;
      new.restaurant_city := null;
      new.restaurant_country_code := null;
    end if;
  end if;
  if new.restaurant_place_id is not null then
    select p.city, p.country_code into new.restaurant_city, new.restaurant_country_code
    from public.restaurant_catalog_places p where p.id = new.restaurant_place_id;
  end if;
  new.restaurant_city := nullif(btrim(new.restaurant_city), '');
  return new;
end
$$;
revoke execute on function public.normalize_entry_visit() from public, anon, authenticated;
create trigger normalize_entry_visit before insert or update on public.entries
  for each row execute function public.normalize_entry_visit();
create trigger normalize_draft_visit before insert or update on public.entry_drafts
  for each row execute function public.normalize_entry_visit();
