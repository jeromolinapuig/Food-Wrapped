import { describe, expect, it } from 'vitest';
import { i18n } from './i18n';
import { REPORT_REASONS, reportReasonKey, reportStatusKey } from './reportReasons';
import es from '../locales/es/legal.json';
import en from '../locales/en/legal.json';
import de from '../locales/de/legal.json';
import fr from '../locales/fr/legal.json';
import itLocale from '../locales/it/legal.json';
import ja from '../locales/ja/legal.json';
import th from '../locales/th/legal.json';

describe('report translations using production i18n configuration', () => {
  it('resolves every choice and status in all seven languages', async () => {
    const original = i18n.language;
    try {
      for (const [language, resource] of Object.entries({ es, en, de, fr, it: itLocale, ja, th })) {
        await i18n.changeLanguage(language);
        const keys = ['legal.reportPost', 'legal.reportReason', 'legal.reportSelectReason', 'legal.reportSend',
          ...REPORT_REASONS.map(reportReasonKey), ...(['success','duplicate','error'] as const).map(reportStatusKey)];
        for (const key of keys) {
          const value = resource[key.split('.')[1] as keyof typeof resource];
          expect(value).toBeTruthy();
          expect(i18n.t(key)).toBe(value);
        }
      }
      await i18n.changeLanguage('es');
      expect(i18n.t(reportStatusKey('success'))).toBe('Denuncia enviada. Gracias.');
      expect(i18n.t(reportReasonKey('spam'))).toBe('Spam o estafa');
    } finally { await i18n.changeLanguage(original); }
  });
});
