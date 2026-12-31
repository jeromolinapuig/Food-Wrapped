"""Export bounded restaurant data from Overture, then optionally upsert via the server API.

No user data or GPS is sent to Overture, and no commercial mapping credentials are needed.
Artifacts can be reviewed and measured before applying them to Supabase.
"""
import argparse
import json
import re
import os
import urllib.request
from pathlib import Path

REGIONS = {
    'madrid': ('ES', (-3.82, 40.30, -3.55, 40.54)),
    'valencia': ('ES', (-0.48, 39.38, -0.29, 39.55)),
    'tokyo': ('JP', (139.57, 35.55, 139.92, 35.82)),
}
# Include mainland, Balearics, Ceuta, Melilla and Canary Islands. Explicit
# Overture country codes avoid importing neighboring countries from the bbox.
SPAIN_BOUNDS = (-18.2, 27.5, 4.5, 44.0)
MAX_SPAIN_ROWS = 400000  # fail rather than silently truncate a national export
DEFAULT_RELEASE = '2026-12-16.0'
FIELDS = ('id', 'name', 'city', 'country_code', 'address', 'latitude', 'longitude', 'category', 'source_release', 'sources', 'confidence')


def normalize(row, country):
    place = dict(zip(FIELDS, row))
    place['id'] = str(place['id'])
    place['name'] = (place['name'] or '').strip()[:300]
    place['city'] = (place['city'] or '').strip()[:120] or None
    place['country_code'] = (place['country_code'] or country).upper()
    place['sources'] = json.loads(place['sources'] or '[]')
    if not place['name'] or not re.fullmatch(r'[A-Z]{2}', place['country_code']):
        return None
    if not (-90 <= place['latitude'] <= 90 and -180 <= place['longitude'] <= 180):
        return None
    return place


def extract(regions, release, limit, output):
    import duckdb
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}\.\d+', release):
        raise ValueError('Specify an Overture release in YYYY-MM-DD.N format')
    if not 1 <= limit <= 20000:
        raise ValueError('Per-region limit must be 1–20000')
    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2'; SET threads=4;")
    # Overture points have equal bbox minima and maxima. Reference named fields,
    # because the December 2026 schema changed the order of the bbox struct.
    path = f's3://overturemaps-us-west-2/release/{release}/theme=places/type=place/*.parquet'
    query = """
    SELECT id, names.primary, addresses[1].locality, addresses[1].country,
           addresses[1].freeform, bbox.ymin, bbox.xmin,
           taxonomy.primary, ?, CAST(sources AS JSON), confidence
    FROM read_parquet(?)
    WHERE bbox.xmin BETWEEN ? AND ? AND bbox.ymin BETWEEN ? AND ?
      AND names.primary IS NOT NULL AND length(trim(names.primary)) > 0
      AND (taxonomy.primary ILIKE '%restaurant%' OR taxonomy.primary ILIKE '%burger%'
           OR taxonomy.primary ILIKE '%fast_food%' OR list_contains(taxonomy.hierarchy, 'restaurant'))
      AND (operating_status IS NULL OR operating_status NOT IN ('permanently_closed'))
      AND (confidence IS NULL OR confidence >= 0.6)
      AND (addresses[1].country = ? OR (NOT ? AND addresses[1].country IS NULL))
    ORDER BY confidence DESC NULLS LAST, id
    LIMIT ?
    """
    seen = set()
    output.parent.mkdir(parents=True, exist_ok=True)
    stats = {}
    with output.open('w', encoding='utf-8') as file:
        for region in regions:
            national = region == 'spain'
            country, (west, south, east, north) = ('ES', SPAIN_BOUNDS) if national else REGIONS[region]
            results = con.execute(query, [release, path, west, east, south, north, country, national, MAX_SPAIN_ROWS + 1 if national else limit]).fetchall()
            if national and len(results) > MAX_SPAIN_ROWS:
                raise RuntimeError('National export exceeds safety limit; measure storage before expanding.')
            count = 0
            for row in results:
                place = normalize(row, country)
                if place is None or place['id'] in seen:
                    continue
                seen.add(place['id'])
                file.write(json.dumps(place, ensure_ascii=False, separators=(',', ':')) + '\n')
                count += 1
            if count == 0:
                raise RuntimeError(f'No venues returned for {region}; check dataset and schema.')
            stats[region] = count
    print(json.dumps({'release': release, 'regions': stats, 'total': len(seen), 'bytes': output.stat().st_size}, ensure_ascii=False))


def apply(file):
    # Explicit, separate operator step; never called automatically by a PR.
    url = os.environ['SUPABASE_URL'].rstrip('/')
    key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
    if not url.startswith('https://') or not key:
        raise ValueError('Use the intended HTTPS Supabase project and a server-only key.')
    def submit(batch):
        req = urllib.request.Request(
            url + '/rest/v1/restaurant_catalog_places?on_conflict=id',
            data=json.dumps(batch).encode(),
            headers={'apikey': key, 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json',
                     'Prefer': 'resolution=merge-duplicates,return=minimal'}, method='POST')
        with urllib.request.urlopen(req, timeout=60) as response:
            if response.status not in (200, 201, 204):
                raise RuntimeError(f'Catalog import HTTP {response.status}')
    batch, total = [], 0
    with file.open(encoding='utf-8') as source:
        for line in source:
            place = json.loads(line)
            if set(place) != set(FIELDS):
                raise ValueError('Invalid catalog artifact fields')
            batch.append(place)
            if len(batch) == 200:
                submit(batch)
                total += len(batch)
                batch.clear()
        if batch:
            submit(batch)
            total += len(batch)
    print(f'Upserted {total} Overture venues (no existing venues removed).')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--release', default=DEFAULT_RELEASE)
    parser.add_argument('--regions', nargs='+', choices=[*REGIONS, 'spain'], default=['spain', 'tokyo'])
    parser.add_argument('--limit', type=int, default=10000)
    parser.add_argument('--output', type=Path, default=Path('restaurant-catalog.jsonl'))
    parser.add_argument('--apply-file', type=Path, help='Explicitly apply a reviewed artifact using server credentials')
    args = parser.parse_args()
    if args.apply_file:
        apply(args.apply_file)
    else:
        extract(args.regions, args.release, args.limit, args.output)


if __name__ == '__main__':
    main()
