export const COMMUNITY_TERMS_VERSION = '1';
export const SUPPORT_EMAIL = 'burgerwrapped@gmail.com';
export const PUBLIC_LEGAL_PATHS = ['/privacy', '/delete-account', '/community-guidelines', '/terms'] as const;

export const isPublicLegalPath = (path: string) =>
  PUBLIC_LEGAL_PATHS.some((legalPath) => path === legalPath || path === `${legalPath}/`);

export const hasAcceptedCommunityTerms = (metadata: Record<string, unknown> | null | undefined) =>
  metadata?.community_terms_version === COMMUNITY_TERMS_VERSION &&
  typeof metadata.community_terms_accepted_at === 'string' &&
  Number.isFinite(Date.parse(metadata.community_terms_accepted_at));

export const accountDeletionMailto = (subject: string, message: string) =>
  `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
