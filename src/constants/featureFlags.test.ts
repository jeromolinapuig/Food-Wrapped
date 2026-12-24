import { afterEach, expect, it, vi } from 'vitest';
import { getAnnualWrappedYear } from './featureFlags';

afterEach(() => vi.unstubAllEnvs());

it.each([
  [new Date(2026, 11, 14, 23, 59), null],
  [new Date(2026, 11, 15), 2026],
  [new Date(2026, 11, 31, 23, 59), 2026],
  [new Date(2027, 0, 1), 2026],
  [new Date(2027, 0, 31, 23, 59), 2026],
  [new Date(2027, 1, 1), null],
  [new Date(2027, 11, 14), null],
  [new Date(2027, 11, 15), 2027],
  [new Date(2028, 0, 1), 2027],
])('selects the annual Wrapped for %s', (date, expected) => {
  vi.stubEnv('VITE_ANNUAL_WRAPPED_ENABLED', 'true');
  expect(getAnnualWrappedYear(date)).toBe(expected);
});

it('respects the feature flag in January', () => {
  vi.stubEnv('VITE_ANNUAL_WRAPPED_ENABLED', 'false');
  expect(getAnnualWrappedYear(new Date(2027, 0, 1))).toBeNull();
});
