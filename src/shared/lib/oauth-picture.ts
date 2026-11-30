/** Facebook returns `picture` as `{ data: { url } }`, Google as a plain string. */
export function getOAuthPicture(profile: unknown): string | null {
  const raw = (profile as { picture?: unknown } | null | undefined)?.picture;
  if (typeof raw === 'string') return raw;
  if (raw !== null && typeof raw === 'object' && 'data' in raw) {
    return (raw as { data?: { url?: string } }).data?.url ?? null;
  }
  return null;
}
