import { useEffect, useRef, useState } from 'react';
import { ArrowBackRounded, LocationOnRounded, MyLocationRounded, SearchRounded } from '@mui/icons-material';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, List, ListItemButton, ListItemText, TextField, Typography, useMediaQuery, useTheme } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Map as LibreMap, NavigationControl, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { findCatalogPlaces, type CatalogPlace, type PhotoLocation, type RestaurantVisit } from '../../utils/restaurantVisit';
import { findMapCity, findMapNames, findMapPlace, findMapPlaces, initialMapView, mapGeoJson, visibleMapBounds, type MapBounds } from '../../utils/restaurantMap';
import { requestMapLocation, type MapLocationResult } from '../../utils/mapDeviceLocation';
import './RestaurantMapDialog.css';

setWorkerUrl(workerUrl);
const SOURCE = 'bw-places';
const LAYER = 'bw-venues';

export default function RestaurantMapDialog({ visit, photo, restaurantName, onClose, onSelect }: {
  visit: RestaurantVisit; photo: PhotoLocation | null; restaurantName?: string;
  onClose: () => void; onSelect: (place: CatalogPlace) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const accent = theme.palette.primary.main;
  const dark = theme.palette.mode === 'dark';
  const [mapContainer, setMapContainer] = useState<HTMLDivElement | null>(null);
  const mapRef = useRef<LibreMap | null>(null);
  const [initial] = useState(() => ({ visit, view: initialMapView(photo, visit.restaurant_country_code), photo: Boolean(photo) }));
  const [mapStatus, setMapStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [bounds, setBounds] = useState<MapBounds | null>(null);
  const [places, setPlaces] = useState<CatalogPlace[]>([]);
  const [areaStatus, setAreaStatus] = useState<'zoom' | 'loading' | 'ready' | 'truncated' | 'error'>('zoom');
  const [selected, setSelected] = useState<CatalogPlace | null>(null);
  const [term, setTerm] = useState(() => restaurantName?.trim() ?? '');
  const [search, setSearch] = useState<{ city: CatalogPlace | null; places: CatalogPlace[] } | null>(null);
  const [searchStatus, setSearchStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [locationStatus, setLocationStatus] = useState<'idle' | 'locating' | MapLocationResult['status']>('idle');
  const initialLocation = useRef<Promise<MapLocationResult> | null>(null);
  const locationRequestId = useRef(0);
  const cameraInteractionId = useRef(0);
  const searchId = useRef(0);
  const placesRef = useRef<CatalogPlace[]>([]);
  const selectedRef = useRef<CatalogPlace | null>(null);
  const searchUsed = useRef(false);

  useEffect(() => {
    if (!mapContainer) return;
    setMapStatus('loading');
    let active = true;
    let map: LibreMap | null = null;
    let observer: ResizeObserver | null = null;
    let loaded = false;
    const timeout = window.setTimeout(() => {
      if (!loaded && active) setMapStatus('failed');
    }, 18000);
    try {
      map = new LibreMap({
        container: mapContainer,
        style: 'https://tiles.openfreemap.org/styles/' + (dark ? 'dark' : 'liberty'),
        center: initial.view.center, zoom: initial.view.zoom, maxZoom: 19,
        renderWorldCopies: false, dragRotate: false, pitchWithRotate: false,
        attributionControl: { compact: false },
      });
      const instance = map;
      mapRef.current = instance;
      instance.touchZoomRotate.disableRotation();
      instance.addControl(new NavigationControl({ showCompass: false }), 'top-right');
      const updateBounds = () => {
        if (!active) return;
        const b = instance.getBounds();
        const next = visibleMapBounds({ south: b.getSouth(), north: b.getNorth(), west: b.getWest(), east: b.getEast() }, instance.getZoom());
        setBounds(old => JSON.stringify(old) === JSON.stringify(next) ? old : next);
      };
      instance.on('load', () => {
        if (!active) return;
        loaded = true;
        window.clearTimeout(timeout);
        instance.addSource(SOURCE, { type: 'geojson', data: mapGeoJson(placesRef.current, selectedRef.current) });
        instance.addLayer({ id: LAYER, type: 'circle', source: SOURCE,
          layout: { 'circle-sort-key': ['get', 'priority'] },
          paint: {
            'circle-color': ['match', ['get', 'priority'], 3, accent, 2, accent, 1, '#e78a35', '#7d8593'],
            'circle-radius': ['match', ['get', 'priority'], 3, 10, 2, 8, 1, 7, 5],
            'circle-stroke-color': dark ? '#15151b' : '#ffffff',
            'circle-stroke-width': ['case', ['get', 'selected'], 3, 1.5],
          } });
        instance.on('click', LAYER, event => {
          searchUsed.current = true;
          cameraInteractionId.current += 1;
          const id = event.features?.[0]?.properties?.id;
          const place = placesRef.current.find(p => p.id === id) ?? (selectedRef.current?.id === id ? selectedRef.current : null);
          if (place) { setSelected(place); setSearch(null); }
        });
        instance.on('mouseenter', LAYER, () => { instance.getCanvas().style.cursor = 'pointer'; });
        instance.on('mouseleave', LAYER, () => { instance.getCanvas().style.cursor = ''; });
        setMapStatus('ready');
        updateBounds();
      });
      instance.on('moveend', updateBounds);
      const onUserMove = () => { searchUsed.current = true; cameraInteractionId.current += 1; };
      instance.on('dragstart', onUserMove);
      instance.on('zoomstart', event => { if (event.originalEvent) onUserMove(); });
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(() => instance.resize());
        observer.observe(mapContainer);
      }
    } catch { setMapStatus('failed'); }
    // A confirmed branch takes precedence over photo-derived geography, then a typed city.
    // Search remains usable even on devices without WebGL.
    const moveToInitial = async () => {
      const confirmed = initial.visit.restaurant_place_id ? await findMapPlace(initial.visit.restaurant_place_id) : null;
      const place = confirmed ?? (!initial.photo && initial.visit.restaurant_city
        ? await findMapCity(initial.visit.restaurant_city, initial.visit.restaurant_country_code) : null);
      if (active && !searchUsed.current && place) {
        if (confirmed) setSelected(confirmed);
        map?.jumpTo({ center: [place.longitude, place.latitude], zoom: confirmed ? 16 : 14 });
      }
    };
    void moveToInitial().catch(() => { /* Keep the default map view and manual search. */ });
    return () => {
      active = false;
      window.clearTimeout(timeout);
      observer?.disconnect();
      map?.remove();
      mapRef.current = null;
    };
  }, [accent, dark, initial, mapContainer]);

  // Only when opening the picker. Keep a confirmed venue visible when editing;
  // otherwise location takes precedence over the photo/city fallback if granted.
  useEffect(() => {
    if (!mapContainer || !mapRef.current || initial.visit.restaurant_place_id) return;
    let active = true;
    const id = ++locationRequestId.current;
    setLocationStatus('locating');
    initialLocation.current ??= requestMapLocation();
    void initialLocation.current.then(result => {
      if (!active || id !== locationRequestId.current) return;
      setLocationStatus(result.status);
      if (result.status === 'located' && !searchUsed.current) {
        searchUsed.current = true; // Don't allow a slower initial-city lookup to overwrite this camera.
        mapRef.current?.jumpTo(result.view);
      }
    });
    return () => { active = false; };
  }, [initial, mapContainer]);

  const recenterOnDevice = async () => {
    searchUsed.current = true;
    const interaction = ++cameraInteractionId.current;
    const id = ++locationRequestId.current;
    setLocationStatus('locating');
    const result = await requestMapLocation(true);
    if (id !== locationRequestId.current) return;
    setLocationStatus(result.status);
    if (result.status === 'located' && interaction === cameraInteractionId.current) mapRef.current?.jumpTo(result.view);
  };

  useEffect(() => {
    if (mapStatus !== 'ready' || !bounds) {
      setPlaces([]);
      setAreaStatus('zoom');
      return;
    }
    let active = true;
    setAreaStatus('loading');
    const timer = window.setTimeout(() => {
      void findMapPlaces(bounds).then(result => {
        if (!active) return;
        setPlaces(result.places);
        setAreaStatus(result.truncated ? 'truncated' : 'ready');
      }).catch(() => { if (active) { setPlaces([]); setAreaStatus('error'); } });
    }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [bounds, mapStatus]);

  useEffect(() => {
    placesRef.current = places;
    selectedRef.current = selected;
    const source = mapRef.current?.getSource<GeoJSONSource>(SOURCE);
    if (source) void source.setData(mapGeoJson(places, selected));
  }, [places, selected, mapStatus]);

  useEffect(() => () => { searchId.current += 1; locationRequestId.current += 1; }, []);

  const runSearch = async () => {
    if (term.trim().length < 2) return;
    searchUsed.current = true;
    cameraInteractionId.current += 1;
    const id = ++searchId.current;
    setSearchStatus('loading');
    setSearch(null);
    const [city, local, results] = await Promise.allSettled([
      findMapCity(term),
      bounds ? findMapNames(term, bounds) : Promise.resolve([]),
      findCatalogPlaces(term),
    ]);
    if (id !== searchId.current) return;
    if (city.status === 'rejected' && results.status === 'rejected' && (!bounds || local.status === 'rejected')) { setSearchStatus('error'); return; }
    const names = [...(local.status === 'fulfilled' ? local.value : []), ...(results.status === 'fulfilled' ? results.value : [])];
    setSearch({ city: city.status === 'fulfilled' ? city.value : null, places: [...new Map(names.map(p => [p.id, p])).values()].slice(0, 20) });
    setSearchStatus('idle');
  };
  const focusPlace = (place: CatalogPlace, city = false) => {
    searchUsed.current = true;
    cameraInteractionId.current += 1;
    setSearch(null);
    if (!city) setSelected(place);
    else setSelected(null);
    if (city && mapStatus !== 'ready') {
      // The city is a camera target, never a selectable fake restaurant.
      setTerm(place.city ?? '');
      const id = ++searchId.current;
      setSearchStatus('loading');
      void findMapPlaces({ south: place.latitude - 0.02, north: place.latitude + 0.02, west: place.longitude - 0.02, east: place.longitude + 0.02 })
        .then(result => { if (id === searchId.current) { setSearch({ city: null, places: result.places.slice(0, 20) }); setSearchStatus('idle'); } })
        .catch(() => { if (id === searchId.current) setSearchStatus('error'); });
      return;
    }
    mapRef.current?.easeTo({ center: [place.longitude, place.latitude], zoom: city ? 14 : 16, duration: 300 });
  };
  const statusText = mapStatus === 'loading' ? t('addEntry.mapLoading') : mapStatus === 'failed' ? t('addEntry.mapUnavailable') :
    areaStatus === 'zoom' ? t('addEntry.mapZoom') : areaStatus === 'loading' ? t('addEntry.mapLoading') :
    areaStatus === 'truncated' ? t('addEntry.mapTooMany') : areaStatus === 'error' ? t('addEntry.mapSearchError') :
    places.length ? t('addEntry.mapTap') : t('addEntry.mapEmpty');

  return <Dialog open onClose={onClose} fullScreen={fullScreen} fullWidth maxWidth="md" aria-labelledby="bw-map-title"
    slotProps={{ paper: { className: 'bw-map-dialog', sx: { borderRadius: fullScreen ? 0 : '24px', maxHeight: fullScreen ? '100%' : '90dvh' } } }}>
    <DialogTitle id="bw-map-title" className="bw-map-header" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, pt: 'max(12px, env(safe-area-inset-top))', pb: 1.5, fontWeight: 750 }}>
      <IconButton aria-label={t('common.cancel')} onClick={onClose}><ArrowBackRounded /></IconButton>
      {t('addEntry.mapTitle')}
    </DialogTitle>
    <DialogContent className="bw-map-content" sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, px: { xs: 2, sm: 3 } }}>
      <Box component="form" onSubmit={(event) => { event.preventDefault(); void runSearch(); }} sx={{ display: 'flex', gap: 1 }}>
        <TextField fullWidth size="small" placeholder={t('addEntry.mapSearchPlaceholder')} value={term} onChange={event => {
          searchUsed.current = true; cameraInteractionId.current += 1;
          setTerm(event.target.value); searchId.current += 1; setSearch(null); setSearchStatus('idle');
        }} slotProps={{ htmlInput: { maxLength: 100, 'aria-label': t('addEntry.mapSearchPlaceholder') } }}
          sx={{ '& .MuiInputBase-input::placeholder': { color: 'text.secondary', opacity: 1 } }} />
        <Button type="submit" variant="contained" disabled={term.trim().length < 2 || searchStatus === 'loading'} aria-label={t('addEntry.mapSearch')} sx={{ minWidth: 48, px: 1.5 }}><SearchRounded /></Button>
      </Box>
      <Typography variant="caption" color="text.secondary">{t('addEntry.mapPrivacy')}</Typography>
      {searchStatus !== 'idle' && <Typography variant="body2" role="status">{t(searchStatus === 'loading' ? 'addEntry.mapLoading' : 'addEntry.mapSearchError')}</Typography>}
      {search && <List dense className="bw-map-search-results" aria-label={t('addEntry.catalogResults')} sx={{ bgcolor: 'action.hover', borderRadius: '16px', py: 0.5 }}>
        {search.city && <ListItemButton onClick={() => focusPlace(search.city!, true)}><LocationOnRounded color="primary" sx={{ mr: 1 }} /><ListItemText primary={search.city.city} secondary={t('addEntry.mapCityResult')} /></ListItemButton>}
        {search.places.map(place => <ListItemButton key={place.id} onClick={() => focusPlace(place)}><ListItemText primary={place.name} secondary={[place.address, place.city, place.country_code].filter(Boolean).join(' · ')} /></ListItemButton>)}
        {!search.city && !search.places.length && <Typography variant="body2" sx={{ p: 2 }}>{t('addEntry.mapEmpty')}</Typography>}
      </List>}
      <Box className="bw-map-wrap" sx={{ bgcolor: 'action.hover', borderColor: 'divider',
        '& .maplibregl-ctrl-group': { bgcolor: 'background.paper', color: 'text.primary' },
        '& .maplibregl-ctrl-group button': { borderColor: 'divider', width: 40, height: 40 },
        '& .maplibregl-ctrl-group .maplibregl-ctrl-icon': { filter: dark ? 'invert(1)' : 'none' } }}>
        <div ref={setMapContainer} className="bw-map-canvas" aria-label={t('addEntry.mapTitle')} />
        {mapStatus !== 'ready' && <div className="bw-map-status"><Typography variant="body2">{statusText}</Typography></div>}
        {mapStatus === 'ready' && <IconButton title={t('addEntry.mapMyLocation')} aria-label={t('addEntry.mapMyLocation')}
          onClick={() => void recenterOnDevice()} disabled={locationStatus === 'locating'}
          sx={{ position: 'absolute', top: 100, right: 10, borderRadius: '14px', bgcolor: 'background.paper',
            color: 'primary.main', width: 40, height: 40, boxShadow: 2, '&:hover': { bgcolor: 'background.paper' } }}>
          <MyLocationRounded fontSize="small" />
        </IconButton>}
      </Box>
      <div className="bw-map-legend">
        <span><i style={{ background: accent }} />{t('addEntry.mapBurger')}</span>
        <span><i style={{ background: '#e78a35' }} />{t('addEntry.mapFastFood')}</span>
        <span><i style={{ background: '#7d8593' }} />{t('addEntry.mapOther')}</span>
      </div>
      {mapStatus === 'ready' && <Typography variant="caption" color="text.secondary" role="status">{statusText}</Typography>}
      {locationStatus !== 'idle' && locationStatus !== 'located' && <Typography variant="caption" color="text.secondary" role="status">
        {t(locationStatus === 'locating' ? 'addEntry.mapLocating' : locationStatus === 'denied' ? 'addEntry.mapLocationDenied' : 'addEntry.mapLocationUnavailable')}
      </Typography>}
      <Typography variant="caption" color="text.secondary"><a className="bw-map-attribution" href="https://docs.overturemaps.org/attribution/" target="_blank" rel="noreferrer">© Overture Maps Foundation · © 2024 Foursquare Labs, Inc.</a></Typography>
    </DialogContent>
    <DialogActions sx={{ flexDirection: 'column', borderTop: '1px solid', borderColor: 'divider', px: { xs: 2, sm: 3 }, pt: 1.5, pb: 'max(16px, env(safe-area-inset-bottom))', gap: 1, '& > :not(:first-of-type)': { ml: 0 } }}>
      {selected && <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '18px', width: '100%', bgcolor: 'action.hover', display: 'flex', gap: 1.5, p: 1.5, alignItems: 'center' }}>
        <LocationOnRounded color="primary" /><Box sx={{ minWidth: 0 }}><Typography fontWeight={750}>{selected.name}</Typography>
          <Typography variant="body2" color="text.secondary">{[selected.address, selected.city, selected.country_code].filter(Boolean).join(' · ')}</Typography></Box>
      </Box>}
      <Button fullWidth variant="contained" disabled={!selected} onClick={() => { if (selected) onSelect(selected); }} sx={{ py: 1.4 }}>{t('addEntry.mapSelect')}</Button>
    </DialogActions>
  </Dialog>;
}
