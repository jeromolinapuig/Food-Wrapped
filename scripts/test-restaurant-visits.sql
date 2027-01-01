\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create role service_role;
create table public.entries (id int primary key, burger_origin text, restaurant_id uuid, user_id uuid);
create table public.entry_drafts (id int primary key, burger_origin text, restaurant_id text, user_id uuid);
insert into public.entries (id, burger_origin) values (1,'restaurant'),(2,'homemade');
\ir ../supabase/migrations/20261231200121_restaurant_catalog_and_visits.sql
\ir ../supabase/migrations/20261231200738_index_restaurant_catalog_name_search.sql
\ir ../supabase/migrations/20261231211743_index_restaurant_catalog_coordinates.sql
insert into public.restaurant_catalog_places (id,name,city,country_code,address,latitude,longitude,source_release)
values ('venue1','Fixture Burger','Madrid','ES','Fixture address',40.4,-3.7,'fixture');
do $$
begin
  if exists(select from public.entries where is_delivery is not null or restaurant_place_id is not null) then
    raise exception 'Legacy rows were modified';
  end if;
end $$;
grant select,insert,update on public.entries, public.entry_drafts to authenticated;
set role authenticated;
do $$ begin
  if not exists(select 1 from public.restaurant_catalog_places
    where latitude >= 40.375 and latitude < 40.425 and longitude >= -3.725 and longitude < -3.675
    and id='venue1') then
    raise exception 'Authenticated nearby catalog lookup failed';
  end if;
end $$;
insert into public.entries (id, burger_origin, restaurant_id, is_delivery, restaurant_place_id, restaurant_city, restaurant_country_code)
values (3,'restaurant','11111111-1111-1111-1111-111111111111',false,'venue1','Wrong','JP');
insert into public.entry_drafts (id, burger_origin, is_delivery, restaurant_place_id)
values (1,'restaurant',true,'venue1');
insert into public.entries (id, burger_origin,is_delivery,restaurant_city,restaurant_country_code)
values (4,'restaurant',true,'Tokyo','JP'),(5,'homemade',true,'Tokyo','JP');
do $$
begin
  if not exists(select from public.entries where id=3 and is_delivery=false and restaurant_city='Madrid' and restaurant_country_code='ES') then
    raise exception 'Catalog location not normalized';
  end if;
  if not exists(select from public.entry_drafts where id=1 and is_delivery=true and restaurant_city='Madrid') then
    raise exception 'Draft not normalized';
  end if;
  if not exists(select from public.entries where id=4 and is_delivery=true and restaurant_city='Tokyo' and restaurant_place_id is null) then
    raise exception 'Manual delivery location not preserved';
  end if;
  if exists(select from public.entries where id=5 and (is_delivery is not null or restaurant_city is not null or restaurant_country_code is not null)) then
    raise exception 'Homemade entry kept restaurant metadata';
  end if;
  begin
    insert into public.restaurant_catalog_places (id,name,latitude,longitude,source_release) values ('injected','Invalid',0,0,'test');
    raise exception 'Authenticated catalog write allowed';
  exception when insufficient_privilege then null;
  end;
end $$;
update public.entries set restaurant_id='22222222-2222-2222-2222-222222222222' where id=3;
do $$ begin
  if exists(select from public.entries where id=3 and (restaurant_place_id is not null or restaurant_city is not null)) then
    raise exception 'Old app changed restaurant but retained stale branch';
  end if;
end $$;
reset role;
set role anon;
do $$ begin
  begin
    perform id from public.restaurant_catalog_places;
    raise exception 'Anon catalog access unintentionally granted';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
