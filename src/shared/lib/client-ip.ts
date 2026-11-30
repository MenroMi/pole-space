import { BlockList, isIP } from 'node:net';

// https://www.cloudflare.com/ips/ (fetched 2026-11-30). Cloudflare rarely changes it; re-check if limits start pooling users.
const CLOUDFLARE_RANGES = [
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22',
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32',
];

const cloudflare = new BlockList();
for (const range of CLOUDFLARE_RANGES) {
  const [network, prefix] = range.split('/');
  cloudflare.addSubnet(network, Number(prefix), isIP(network) === 6 ? 'ipv6' : 'ipv4');
}

function isCloudflare(ip: string): boolean {
  const family = isIP(ip);
  return family !== 0 && cloudflare.check(ip, family === 6 ? 'ipv6' : 'ipv4');
}

let warnedMissing = false;

/**
 * Rate-limit key for anonymous requests. Vercel sets `x-forwarded-for` to the peer it sees, which behind
 * our Cloudflare proxy is a Cloudflare edge, so only then is Cloudflare's `cf-connecting-ip` trusted.
 */
export function getClientIp(headers: Pick<Headers, 'get'>): string {
  const peer = headers.get('x-forwarded-for')?.split(',')[0].trim();
  if (peer) {
    const viaCloudflare = headers.get('cf-connecting-ip')?.trim();
    if (viaCloudflare && isIP(viaCloudflare) && isCloudflare(peer)) return viaCloudflare;
    return peer;
  }

  if (process.env.NODE_ENV === 'production' && !warnedMissing) {
    warnedMissing = true;
    console.warn('[client-ip] no x-forwarded-for header: anonymous rate limits share one bucket');
  }
  return process.env.RATELIMIT_FALLBACK_IP ?? '';
}
