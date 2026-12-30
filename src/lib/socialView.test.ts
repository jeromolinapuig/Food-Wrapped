import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSocialViewFetch, isModerationRoute, SOCIAL_VIEW_HEADER } from './socialView';

describe('social request context', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
  });
  it('only treats actual administration and explicitly linked detail routes as moderation', () => {
    expect(isModerationRoute('/admin/reports', null)).toBe(true);
    expect(isModerationRoute('/users/example', { returnTo: '/admin/users', adminView: true })).toBe(true);
    expect(isModerationRoute('/posts/example', { returnTo: '/admin/reports' })).toBe(true);
    expect(isModerationRoute('/users/example', { returnTo: '/admin/users' })).toBe(false);
    expect(isModerationRoute('/feed', { returnTo: '/admin/users', adminView: true })).toBe(false);
    expect(isModerationRoute('/administer', null)).toBe(false);
    expect(isModerationRoute('/search', null)).toBe(false);
  });
  it('marks normal and moderation REST requests while preserving credentials and leaving auth untouched', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response());
    vi.stubGlobal('fetch', fetch);
    const socialFetch = createSocialViewFetch('https://example.invalid');
    window.history.replaceState(null, '', '/feed');
    const init = { headers: { authorization: 'Bearer test', apikey: 'test' } };
    await socialFetch('https://example.invalid/rest/v1/profiles', init);
    expect(fetch.mock.calls[0][1].headers.get(SOCIAL_VIEW_HEADER)).toBe('normal');
    expect(fetch.mock.calls[0][1].headers.get('authorization')).toBe('Bearer test');
    window.history.replaceState({ usr: { returnTo: '/admin/reports' } }, '', '/posts/example');
    await socialFetch('https://example.invalid/rest/v1/entries', init);
    expect(fetch.mock.calls[1][1].headers.get(SOCIAL_VIEW_HEADER)).toBe('moderation');
    await socialFetch('https://example.invalid/auth/v1/token', init);
    expect(fetch.mock.calls[2][1]).toBe(init);
  });
});
