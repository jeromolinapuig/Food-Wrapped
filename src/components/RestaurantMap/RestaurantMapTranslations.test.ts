import { describe, expect, it } from 'vitest';
import { i18n } from '../../lib/i18n';

const keys = [
  'mapShort', 'locationEstimated', 'mapOpen', 'mapTitle', 'mapSearchPlaceholder', 'mapSearch', 'mapPrivacy', 'mapLoading',
  'mapUnavailable', 'mapZoom', 'mapTooMany', 'mapSearchError', 'mapTap', 'mapEmpty',
  'mapCityResult', 'mapBurger', 'mapFastFood', 'mapOther', 'mapSelect',
  'mapMyLocation', 'mapLocating', 'mapLocationDenied', 'mapLocationUnavailable',
];
describe('restaurant map translations', () => {
  it.each(['en', 'es', 'de', 'fr', 'it', 'ja', 'th'])('has every map string in the actual addEntry namespace for %s', lang => {
    expect(i18n.getFixedT(lang)('legal.profileOptions')).toBe(i18n.getResource(lang, 'legal', 'profileOptions'));
    expect(typeof i18n.getResource(lang, 'legal', 'profileOptions')).toBe('string');
    for (const key of keys) {
      const value = i18n.getResource(lang, 'addEntry', key);
      expect(typeof value, `${lang}:${key}`).toBe('string');
      expect(value.trim()).not.toBe('');
      expect(i18n.getFixedT(lang)(`addEntry.${key}`)).toBe(value);
    }
  });
});
