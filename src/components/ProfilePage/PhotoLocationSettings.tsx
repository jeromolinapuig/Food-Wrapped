import { useTranslation } from 'react-i18next';
import { setPhotoLocationPreference, usePhotoLocationPreference } from '../../lib/photoLocationPreference';

export function PhotoLocationSettings({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const preference = usePhotoLocationPreference(userId);
  return (
    <div className="bw-privacy-toggle">
      <div>
        <div className="bw-privacy-title" id="photo-location-title">{t('profile.photoLocationTitle')}</div>
        <div className="bw-privacy-text" id="photo-location-description">{t('profile.photoLocationDescription')}</div>
      </div>
      <label className="bw-switch">
        <input type="checkbox" checked={preference !== 'disabled'}
          aria-labelledby="photo-location-title" aria-describedby="photo-location-description"
          onChange={event => setPhotoLocationPreference(userId, event.target.checked ? 'ask' : 'disabled')} />
        <span className="bw-switch-slider" aria-hidden="true" />
      </label>
    </div>
  );
}
