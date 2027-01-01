import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { CheckRounded, ChevronRightRounded, CloseRounded, ExpandMoreRounded, LocationOnOutlined, MapRounded } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import type { CatalogPlace } from '../../utils/restaurantVisit';
import './PhotoRestaurantSelector.css';

type SelectorView = 'suggestions' | 'selected' | 'manual';

type Props = {
  view: SelectorView;
  places: CatalogPlace[];
  selectedPlace: CatalogPlace | null;
  loading: boolean;
  selectingId: string | null;
  disabled: boolean;
  canRestore: boolean;
  error?: string;
  manual: ReactNode;
  onSelect: (place: CatalogPlace) => void;
  onDismiss: () => void;
  onRestore: () => void;
  onChange: () => void;
  onOpenMap: () => void;
};

const INITIAL_VISIBLE = 3;
const EASING = 'cubic-bezier(.22,.82,.22,1)';
const locationLabel = (place: CatalogPlace) => [place.name, place.address, place.city].filter(Boolean).join(' · ');

export function PhotoRestaurantSelector({
  view, places, selectedPlace, loading, selectingId, disabled, canRestore, error,
  manual, onSelect, onDismiss, onRestore, onChange, onOpenMap,
}: Readonly<Props>) {
  const { t } = useTranslation();
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const prior = useRef<{ height: number; view: SelectorView; expanded: boolean; loading: boolean } | null>(null);
  const heightAnimation = useRef<Animation | null>(null);
  const contentAnimation = useRef<Animation | null>(null);
  const requestedFocus = useRef<'manual' | 'suggestions' | 'selected' | null>(null);
  const firstPlace = useRef<HTMLButtonElement>(null);
  const restore = useRef<HTMLButtonElement>(null);
  const change = useRef<HTMLButtonElement>(null);
  const sharedCity = places.length > 0 && places[0].city && places.every(place => place.city === places[0].city)
    ? places[0].city : null;

  // Animate the measured height, not a guessed max-height. The surrounding form
  // follows the card as it expands or transforms, without adding a scroll area.
  useLayoutEffect(() => {
    const outer = frame.current;
    const inner = content.current;
    if (!outer || !inner) return;
    const previous = prior.current;
    const height = inner.offsetHeight + outer.clientTop * 2;
    const changedView = previous?.view !== view;
    const changed = changedView || previous?.expanded !== expanded || previous?.loading !== loading;
    prior.current = { height, view, expanded, loading };

    if (previous && changed) {
      const start = heightAnimation.current ? outer.getBoundingClientRect().height : previous.height;
      heightAnimation.current?.cancel();
      contentAnimation.current?.cancel();
      heightAnimation.current = null;
      contentAnimation.current = null;
      outer.style.overflow = '';
      if (typeof outer.animate === 'function' && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        if (start > 0 && height > 0 && Math.abs(start - height) > 1) {
          outer.style.overflow = 'hidden';
          const animation = outer.animate([{ height: `${start}px` }, { height: `${height}px` }], {
            duration: 310, easing: EASING,
          });
          heightAnimation.current = animation;
          animation.onfinish = () => {
            if (heightAnimation.current === animation) {
              outer.style.overflow = '';
              heightAnimation.current = null;
            }
          };
        }
        if (changedView) {
          contentAnimation.current = inner.animate([
            { opacity: 0, transform: 'translateY(7px) scale(.985)' },
            { opacity: 1, transform: 'translateY(0) scale(1)' },
          ], { duration: 245, easing: EASING });
        }
      }
    }

    if (requestedFocus.current === view) {
      if (view === 'suggestions' && !firstPlace.current && loading) return;
      requestedFocus.current = null;
      // Do not open the mobile keyboard automatically when the user dismisses GPS.
      const target = view === 'manual' ? restore.current : view === 'selected' ? change.current : firstPlace.current;
      if (target && document.activeElement === document.body) target.focus({ preventScroll: true });
    }
  });

  useEffect(() => () => {
    heightAnimation.current?.cancel();
    contentAnimation.current?.cancel();
  }, []);

  const mapButton = <button type="button" className="bw-photo-selector-map" aria-label={t('addEntry.mapOpen')}
    title={t('addEntry.mapShort')} disabled={disabled} onClick={onOpenMap}>
    <MapRounded aria-hidden="true" />
  </button>;

  return (
    <div className="bw-photo-selector-frame" ref={frame} data-view={view}>
      <div className="bw-photo-selector-content" ref={content}>
        {view === 'suggestions' ? (
          <section className="bw-photo-selector-card" id="bw-restaurant" tabIndex={-1}
            aria-label={t('addEntry.nearbyRestaurants')} aria-busy={loading || Boolean(selectingId)}>
            <div className="bw-photo-selector-head">
              <span className="bw-photo-selector-icon"><LocationOnOutlined aria-hidden="true" /></span>
              <div className="bw-photo-selector-heading">
                <strong>{t('addEntry.photoNearbyTitle')}</strong>
                <span>{[t('addEntry.photoNearbySource'), sharedCity].filter(Boolean).join(' · ')}</span>
              </div>
              {mapButton}
              <button type="button" className="bw-photo-selector-close" disabled={disabled}
                aria-label={t('addEntry.dismissPhotoLocation')} title={t('addEntry.dismissPhotoLocation')}
                onClick={() => { requestedFocus.current = 'manual'; setExpanded(false); onDismiss(); }}>
                <CloseRounded aria-hidden="true" />
              </button>
            </div>
            {loading ? <p className="bw-photo-selector-status" role="status">{t('addEntry.photoLocationSearching')}</p> : (
              <>
                <ul className="bw-photo-selector-list" id={listId} aria-label={t('addEntry.nearbyRestaurants')}>
                  {places.slice(0, expanded ? places.length : INITIAL_VISIBLE).map((place, index) => {
                    const address = [place.address, !sharedCity ? place.city : null].filter(Boolean).join(' · ');
                    return <li key={place.id}>
                      <button type="button" ref={index === 0 ? firstPlace : undefined}
                        className={selectingId === place.id ? 'is-selecting' : undefined}
                        disabled={disabled} aria-label={locationLabel(place)}
                        onClick={() => { requestedFocus.current = 'selected'; onSelect(place); }}>
                        <span className="bw-photo-selector-place">
                          <strong>{place.name}</strong>
                          {address && <span>{address}</span>}
                        </span>
                        {selectingId === place.id ? <CheckRounded aria-hidden="true" /> : <ChevronRightRounded aria-hidden="true" />}
                      </button>
                    </li>;
                  })}
                </ul>
                {places.length > INITIAL_VISIBLE && (
                  <button type="button" className="bw-photo-selector-more" disabled={disabled} aria-expanded={expanded} aria-controls={listId}
                    onClick={() => setExpanded(current => !current)}>
                    {expanded ? t('addEntry.photoNearbyLess') : t('addEntry.photoNearbyMore', { count: places.length - INITIAL_VISIBLE })}
                    <ExpandMoreRounded aria-hidden="true" className={expanded ? 'is-expanded' : undefined} />
                  </button>
                )}
                <a className="bw-photo-selector-attribution" href="https://docs.overturemaps.org/attribution/" target="_blank" rel="noreferrer">© Overture Maps Foundation · © 2024 Foursquare Labs, Inc.</a>
              </>
            )}
            {error && <p className="bw-field-error" role="alert">{error}</p>}
          </section>
        ) : view === 'selected' && selectedPlace ? (
          <section className="bw-photo-selector-selected" aria-label={t('addEntry.photoRestaurantSelected')}>
            <span className="bw-photo-selector-icon bw-photo-selector-check"><CheckRounded aria-hidden="true" /></span>
            <div className="bw-photo-selector-picked" aria-live="polite">
              <span>{t('addEntry.photoRestaurantSelected')}</span>
              <strong>{selectedPlace.name}</strong>
              {[selectedPlace.address, selectedPlace.city].some(Boolean) &&
                <small>{[selectedPlace.address, selectedPlace.city].filter(Boolean).join(' · ')}</small>}
            </div>
            {mapButton}
            <button type="button" ref={change} className="bw-photo-selector-change" disabled={disabled}
              onClick={() => { requestedFocus.current = 'suggestions'; setExpanded(false); onChange(); }}>
              {t('addEntry.photoRestaurantChange')}
            </button>
          </section>
        ) : (
          <>
            {manual}
            {canRestore && <button type="button" ref={restore} className="bw-photo-selector-restore" disabled={disabled} onClick={() => {
              requestedFocus.current = 'suggestions';
              setExpanded(false);
              onRestore();
            }}>
              <LocationOnOutlined aria-hidden="true" />
              {t('addEntry.photoNearbyRestore')}
            </button>}
          </>
        )}
      </div>
    </div>
  );
}
