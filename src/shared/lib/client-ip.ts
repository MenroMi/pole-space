/** First hop of `x-forwarded-for` (set by Vercel), used as the rate-limit key for anonymous requests. */
export function getClientIp(headers: Pick<Headers, 'get'>): string {
  return (
    headers.get('x-forwarded-for')?.split(',')[0].trim() ?? process.env.RATELIMIT_FALLBACK_IP ?? ''
  );
}
