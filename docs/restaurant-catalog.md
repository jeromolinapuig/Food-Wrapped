# Restaurant catalog and future Burger Passport

Version 1.19.0 adds optional visit data to a post and its draft. Canonical restaurants, their burgers, ranks and statistics are unchanged. A physical venue is linked separately by its Overture identifier. Previous entries remain unknown (`is_delivery = null`); future Passport statistics must only treat explicit restaurant visits (`is_delivery = false`) as candidates. Delivery orders may optionally identify the source restaurant, not a visited destination. Homemade entries have no visit details.

The app can search canonical names and imported venue names, set country and city manually, or omit all location fields. An original photo's GPS can suggest a matching nearby venue using locally downloaded catalog search results; original GPS coordinates are not sent to Supabase or a geocoding service and are not serialized into drafts. No location permission is requested. The normal photo crop/compression path re-encodes new uploads. The user must confirm a suggested venue. A missing or ambiguous match is not a failure and may be skipped. Existing photos without metadata remain valid.

## Catalog rollout (server-side, no paid mapping API)

Data source: [Overture Maps Foundation](https://docs.overturemaps.org/attribution/), [Places schema and guide](https://docs.overturemaps.org/guides/places/), [cloud distribution / release paths](https://docs.overturemaps.org/getting-data/cloud-sources/). The importer records the source release and individual contributing sources and retains source attribution. Places data uses CDLA Permissive 2.0, Apache 2.0, and CC0 for AllThePlaces. Foursquare data is copyright 2024 Foursquare Labs, Inc.; Overture transformed it into its schema (2026-03-18). See the official attribution and license notices and review any license changes for future releases.

The initial bounded regions are Madrid, Valencia and Tokyo. They are **not a comprehensive worldwide catalog**. Region limits, confidence filtering and actual Overture coverage may omit some restaurants. Expand region bounding boxes only after measuring storage and query costs. No paid API key, map geocoding endpoint or Overture request per user interaction is needed.

1. Run the Restaurant catalog preview workflow or install the pinned DuckDB dependency and run `python scripts/import_restaurant_catalog.py --output restaurant-catalog.jsonl`. A PR exports a review artifact and does not write to production. Default release is 2026-12-16.0; use a currently available release for subsequent updates.
2. Review generated counts and byte size and ensure the production database has enough quota. Review the license and source metadata. Run the migration using the project's authorized deployment process.
3. Explicitly import the reviewed artifact using a trusted server shell: `python scripts/import_restaurant_catalog.py --apply-file restaurant-catalog.jsonl` with `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` set in the server environment. Never put the service key in the app, repository or logs. Upsert by provider ID, preserving existing references and record history; no destructive sync.
4. Smoke-test new and existing posts, draft reload, manual country/city, catalog search, a GPS photo, a delivery photo, and the normal homemade flow before merging. Check query timing and storage after import. Add regions/increment limits only when the free tier permits.

No map or Passport screen is enabled in 1.19.0.
