import { describe, expect, it } from 'vitest';
import { COMMUNITY_TERMS_VERSION, SUPPORT_EMAIL, accountDeletionMailto, hasAcceptedCommunityTerms, isPublicLegalPath } from './legal';

describe('legal flows', () => {
  it('only accepts the current terms version with a valid acceptance date', () => {
    expect(hasAcceptedCommunityTerms({})).toBe(false);
    expect(hasAcceptedCommunityTerms({ community_terms_version: 'old', community_terms_accepted_at: '2026-12-28T12:00:00Z' })).toBe(false);
    expect(hasAcceptedCommunityTerms({ community_terms_version: COMMUNITY_TERMS_VERSION, community_terms_accepted_at: 'not-a-date' })).toBe(false);
    expect(hasAcceptedCommunityTerms({ community_terms_version: COMMUNITY_TERMS_VERSION, community_terms_accepted_at: '2026-12-28T12:00:00Z' })).toBe(true);
  });

  it('encodes the subject and body of a request without adding personal information', () => {
    const url = new URL(accountDeletionMailto('Request & deletion', 'Hello?'));
    expect(url.pathname).toBe(SUPPORT_EMAIL);
    expect(url.searchParams.get('subject')).toBe('Request & deletion');
    expect(url.searchParams.get('body')).toBe('Hello?');
  });

  it.each(['/delete-account', '/delete-account/', '/privacy', '/terms', '/community-guidelines'])('allows public legal path %s', path => {
    expect(isPublicLegalPath(path)).toBe(true);
  });

  it('does not classify protected paths as legal resources', () => {
    expect(isPublicLegalPath('/profile/settings')).toBe(false);
    expect(isPublicLegalPath('/delete-account/internal')).toBe(false);
  });
});
