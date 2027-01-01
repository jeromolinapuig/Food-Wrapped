import { useId, useMemo, useState } from 'react';
import { ExpandMoreRounded, LocationOnOutlined, MapRounded } from '@mui/icons-material';
import { Autocomplete, Button, Checkbox, FormControlLabel, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { COUNTRY_CODES, type RestaurantVisit, type CatalogPlace } from '../../utils/restaurantVisit';

export function DeliveryCheckbox({ visit, onChange }: { visit: RestaurantVisit; onChange: (value: RestaurantVisit) => void }) {
  const { t } = useTranslation();
  return <div><FormControlLabel
    className="bw-delivery-toggle"
    control={<Checkbox checked={visit.is_delivery === true} indeterminate={visit.is_delivery === null} onChange={(_, checked) => onChange({ ...visit, is_delivery: checked })} />}
    label={t('addEntry.delivery')}
  />{visit.is_delivery === null && <div className="bw-helper">{t('addEntry.deliveryUnknown')}</div>}</div>;
}

export function RestaurantLocationFields({ visit, onChange, places, photoInferred, restaurantName, selectedPlace, photoHint, onDismissPhoto, onOpenMap, disabled }: {
  visit: RestaurantVisit;
  onChange: (value: RestaurantVisit) => void;
  places: CatalogPlace[];
  photoInferred: boolean;
  restaurantName: string;
  selectedPlace: CatalogPlace | null;
  photoHint?: string;
  onDismissPhoto?: () => void;
  onOpenMap: () => void;
  disabled?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const countries = useMemo(() => {
    const formatter = new Intl.DisplayNames([i18n.resolvedLanguage ?? 'en'], { type: 'region' });
    return COUNTRY_CODES.map(code => ({ code, label: formatter.of(code) ?? code })).sort((a, b) => a.label.localeCompare(b.label, i18n.resolvedLanguage));
  }, [i18n.resolvedLanguage]);
  const selected = selectedPlace?.id === visit.restaurant_place_id ? selectedPlace : places.find(place => place.id === visit.restaurant_place_id);
  const update = (patch: Partial<RestaurantVisit>) => onChange({ ...visit, restaurant_place_id: null, ...patch });
  const countryName = (code: string | null) => countries.find(c => c.code === code)?.label ?? code;
  const choose = (place: CatalogPlace) => onChange({ ...visit, restaurant_place_id: place.id, restaurant_city: place.city, restaurant_country_code: place.country_code });
  const locality = [visit.restaurant_city, countryName(visit.restaurant_country_code)].filter(Boolean).join(' · ');
  const summary = locality || (visit.restaurant_place_id ? t('addEntry.selectedLocation') : '');
  const hasLocation = Boolean(visit.restaurant_place_id || visit.restaurant_city || visit.restaurant_country_code);
  return <div className="bw-location-card">
    <div className="bw-location-card-row">
      <button type="button" className="bw-location-toggle" onClick={() => setExpanded(current => !current)}
        aria-expanded={expanded} aria-controls={id} aria-label={t('addEntry.locationOptional')}
        aria-describedby={summary ? `${id}-summary` : undefined} disabled={disabled}>
        <span className="bw-location-icon"><LocationOnOutlined aria-hidden="true" /></span>
        <span className="bw-location-copy">
          <span className="bw-location-title">{t('addEntry.locationOptional')}</span>
          {summary && <span id={`${id}-summary`} className="bw-location-summary">{summary}{photoInferred && !visit.restaurant_place_id ? ` · ${t('addEntry.locationEstimated')}` : ''}</span>}
        </span>
        <ExpandMoreRounded aria-hidden="true" className={expanded ? 'is-expanded' : ''} />
      </button>
      <Button type="button" size="small" variant="text" startIcon={<MapRounded />} onClick={() => { setExpanded(false); onOpenMap(); }}
        aria-label={t('addEntry.mapOpen')} disabled={disabled} className="bw-location-map-button">
        {t('addEntry.mapShort')}
      </Button>
    </div>
    {selected?.address && !expanded && <div className="bw-location-address" title={selected.address}>{selected.address}</div>}
    <div id={id} hidden={!expanded}>
      {expanded && <div className="bw-location-details">
        {visit.restaurant_place_id && <div className="bw-location-selected">
          <span className="bw-label">{t('addEntry.selectedLocation')}</span>
          <span>{[selected?.name ?? restaurantName, selected?.address].filter(Boolean).join(' · ')}</span>
        </div>}
        {photoInferred && !visit.restaurant_place_id && <span className="bw-helper">{t('addEntry.photoLocalityEstimated')}</span>}
        {photoHint && <span className="bw-helper">{photoHint}</span>}
        {onDismissPhoto && <Button size="small" onClick={onDismissPhoto} className="bw-location-clear">{t('addEntry.dismissPhotoLocation')}</Button>}
        <TextField fullWidth size="small" label={t('addEntry.locationCity')} value={visit.restaurant_city ?? ''} inputProps={{ maxLength: 120 }}
          disabled={disabled} onChange={event => update({ restaurant_city: event.target.value })} />
        <Autocomplete
          size="small" options={countries} value={countries.find(c => c.code === visit.restaurant_country_code) ?? null}
          disabled={disabled} onChange={(_, value) => update({ restaurant_country_code: value?.code ?? null })}
          renderInput={params => <TextField {...params} label={t('addEntry.locationCountry')} />}
        />
        {places.length > 0 && !visit.restaurant_place_id && <>
          <span className="bw-helper">{t('addEntry.locationChooseBranch')}</span>
          <ul className="bw-suggestions bw-location-results">
            {places.slice(0, 12).map(place => <li key={place.id}><button type="button" disabled={disabled} onClick={() => { choose(place); setExpanded(false); }}>
              {[place.name, place.address || place.city, countryName(place.country_code)].filter(Boolean).join(' · ')}
            </button></li>)}
          </ul>
        </>}
        {hasLocation && <Button size="small" onClick={() => { update({ restaurant_city: null, restaurant_country_code: null }); setExpanded(false); }}
          disabled={disabled} className="bw-location-clear">{t('addEntry.clearLocation')}</Button>}
        <span className="bw-helper">{t('addEntry.locationHelp')}</span>
        {(places.length > 0 || visit.restaurant_place_id) && <a className="bw-helper" href="https://docs.overturemaps.org/attribution/" target="_blank" rel="noreferrer">© Overture Maps Foundation · © 2024 Foursquare Labs, Inc.</a>}
      </div>}
    </div>
  </div>;
}
