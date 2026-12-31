export type FollowCounts = { followers: number; following: number };

export function parseFollowCounts(value: unknown): FollowCounts | null {
  if (!value || typeof value !== 'object') return null;
  const { followers, following } = value as Partial<FollowCounts>;
  if (typeof followers !== 'number' || typeof following !== 'number' ||
      !Number.isSafeInteger(followers) || !Number.isSafeInteger(following) ||
      followers < 0 || following < 0) return null;
  return { followers, following };
}
