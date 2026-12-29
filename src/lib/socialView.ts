/**
 * A normal social request narrows existing administrator access to respect blocks.
 * This is a presentation context, not an authorization credential: the database
 * still independently checks the authenticated administrator's identity.
 */
export const SOCIAL_VIEW_HEADER = 'x-bw-social-view';

export function isModerationRoute(path: string, routeState: unknown): boolean {
  const adminRoute = /^\/admin(?:\/|$)/;
  if (adminRoute.test(path)) return true;
  if (!routeState || typeof routeState !== 'object') return false;
  const { returnTo, adminView } = routeState as { returnTo?: unknown; adminView?: unknown };
  if (typeof returnTo !== 'string' || !adminRoute.test(returnTo)) return false;
  return /^\/posts\/[^/]+\/?$/.test(path) ||
    (adminView === true && /^\/users\/[^/]+\/?$/.test(path));
}

export function createSocialViewFetch(supabaseUrl: string): typeof fetch {
  const restRoot = new URL('/rest/v1/', supabaseUrl);
  return (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (url.origin !== restRoot.origin || !url.pathname.startsWith(restRoot.pathname)) {
      return globalThis.fetch(input, init);
    }
    const moderation = typeof window !== 'undefined' &&
      isModerationRoute(window.location.pathname, window.history.state?.usr);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set(SOCIAL_VIEW_HEADER, moderation ? 'moderation' : 'normal');
    return globalThis.fetch(input, { ...init, headers });
  };
}
