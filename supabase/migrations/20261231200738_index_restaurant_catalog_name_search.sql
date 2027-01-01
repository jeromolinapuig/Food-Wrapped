-- Accelerate substring name searches without changing catalog data.
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
create index restaurant_catalog_places_name_trgm_idx
  on public.restaurant_catalog_places using gin (name extensions.gin_trgm_ops);
analyze public.restaurant_catalog_places;
