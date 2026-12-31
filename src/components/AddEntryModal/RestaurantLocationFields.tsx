import { useMemo, useState } from 'react';
import { Autocomplete, Button, Checkbox, FormControlLabel, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { COUNTRY_CODES, type RestaurantVisit, type CatalogPlace, type PhotoLocation, closestPhotoPlace } from '../../utils/restaurantVisit';

export function DeliveryCheckbox({ visit, onChange }: { visit: RestaurantVisit; onChange: (value: RestaurantVisit) => void }) {
  const { t } = useTranslation();
  return <div><FormControlLabel
    className="bw-delivery-toggle"
    control={<Checkbox checked={visit.is_delivery === true} indeterminate={visit.is_delivery === null} onChange={(_, checked) => onChange({ ...visit, is_delivery: checked })} />}
    label={t('addEntry.delivery')}
  />{visit.is_delivery === null && <div className="bw-helper">{t('addEntry.deliveryUnknown')}</div>}</div>;
}

export function RestaurantLocationFields({ visit, onChange, places, photoLocation, restaurantName }: {
  visit: RestaurantVisit;
  onChange: (value: RestaurantVisit) => void;
  places: CatalogPlace[];
  photoLocation: PhotoLocation | null;
  restaurantName: string;
}) {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const countries = useMemo(() => {
    const formatter = new Intl.DisplayNames([i18n.resolvedLanguage ?? 'en'], { type: 'region' });
    return COUNTRY_CODES.map(code => ({ code, label: formatter.of(code) ?? code })).sort((a, b) => a.label.localeCompare(b.label, i18n.resolvedLanguage));
  }, [i18n.resolvedLanguage]);
  const suggestion = closestPhotoPlace(places, photoLocation, visit.is_delivery);
  const selected = places.find(place => place.id === visit.restaurant_place_id);
  const show = expanded ?? Boolean(visit.restaurant_city || visit.restaurant_country_code || visit.restaurant_place_id);
  const update = (patch: Partial<RestaurantVisit>) => onChange({ ...visit, restaurant_place_id: null, ...patch });
  const countryName = (code: string | null) => countries.find(c => c.code === code)?.label ?? code;
  const choose = (place: CatalogPlace) => onChange({ ...visit, restaurant_place_id: place.id, restaurant_city: place.city, restaurant_country_code: place.country_code });
  return <div className="bw-field bw-restaurant-location">
    <Button size="small" variant="text" onClick={() => setExpanded(!show)} aria-expanded={show}>
      {t('addEntry.locationOptional')}
    </Button>
    {suggestion && !visit.restaurant_place_id && <div className="bw-location-suggestion">
      <span>{t('addEntry.photoLocationSuggestion')}</span>
      <Button size="small" variant="outlined" onClick={() => { choose(suggestion); setExpanded(true); }}>
        {[suggestion.name, suggestion.address || suggestion.city, countryName(suggestion.country_code)].filter(Boolean).join(' · ')}
      </Button>
    </div>}
    {show && <>
      {visit.restaurant_place_id && <div className="bw-location-suggestion">
        <span>{t('addEntry.selectedLocation')}: {[selected?.name ?? restaurantName, selected?.address || visit.restaurant_city, countryName(visit.restaurant_country_code)].filter(Boolean).join(' · ')}</span>
        <Button size="small" onClick={() => update({ restaurant_city: null, restaurant_country_code: null })}>{t('addEntry.clearLocation')}</Button>
      </div>}
      <TextField fullWidth size="small" label={t('addEntry.locationCity')} value={visit.restaurant_city ?? ''} inputProps={{ maxLength: 120 }}
        onChange={event => update({ restaurant_city: event.target.value })} />
      <Autocomplete
        size="small" options={countries} value={countries.find(c => c.code === visit.restaurant_country_code) ?? null}
        onChange={(_, value) => update({ restaurant_country_code: value?.code ?? null })}
        renderInput={params => <TextField {...params} label={t('addEntry.locationCountry')} />}
      />
      {places.length > 0 && !visit.restaurant_place_id && <>
        <span className="bw-helper">{t('addEntry.locationChooseBranch')}</span>
        <ul className="bw-suggestions bw-location-results">
          {places.slice(0, 12).map(place => <li key={place.id}><button type="button" onClick={() => choose(place)}>
            {[place.name, place.address || place.city, countryName(place.country_code)].filter(Boolean).join(' · ')}
          </button></li>)}
        </ul>
        <a className="bw-helper" href="https://docs.overturemaps.org/attribution/" target="_blank" rel="noreferrer">© Overture Maps Foundation · © 2024 Foursquare Labs, Inc.</a>
      </>}
      <span className="bw-helper">{t('addEntry.locationHelp')}</span>
    </>}
  </div>;
}
