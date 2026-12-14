import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const DEFAULT_MAX_REDIRECTS = 5;

type FetchPublicUrlOptions = {
  readonly headers?: Record<string, string>;
  readonly signal?: AbortSignal;
  readonly maxRedirects?: number;
};

// Rejects any address that would let a resolved (or redirected) URL reach a private,
// loopback, link-local or otherwise reserved host — the core SSRF guard.
export function isPrivateIp(address: string): boolean {
  const ip = address.toLowerCase();

  // IPv4-mapped IPv6 (::ffff:a.b.c.d) is evaluated on its embedded IPv4.
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) {
    return isPrivateIp(mapped[1]);
  }

  if (ip.includes('.')) {
    const parts = ip.split('.').map((part) => Number(part));
    if (parts.length !== 4 || parts.some((part) => Number.isNaN(part) || part < 0 || part > 255)) {
      return true; // malformed → treat as unsafe
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8 (incl. 0.0.0.0)
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    return false;
  }

  // IPv6
  if (ip === '::' || ip === '::1') return true; // unspecified / loopback
  if (ip.startsWith('::ffff:')) return true; // IPv4-mapped in hex form, which is how URL serializes it
  if (ip.startsWith('fe80') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) return true; // fe80::/10 link-local
  if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // fc00::/7 unique-local
  return false;
}

// Checks where the hostname resolves, not just how it is spelled: a public name can point to a private address.
export async function assertPublicUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`invalid url: ${rawUrl}`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`unsupported url scheme: ${url.protocol}`);
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addresses.length) {
    throw new Error(`could not resolve host: ${host}`);
  }
  for (const { address } of addresses) {
    if (isPrivateIp(address)) {
      throw new Error(`host resolves to a blocked address (${address}): ${host}`);
    }
  }
  return url;
}

// Follows redirects manually so every hop's Location is validated before it is requested.
// `fetch`'s automatic redirect handling would skip that per-hop validation.
export async function fetchPublicUrl(startUrl: string, { headers, signal, maxRedirects = DEFAULT_MAX_REDIRECTS }: FetchPublicUrlOptions = {}): Promise<Response> {
  let currentUrl = await assertPublicUrl(startUrl);

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const response = await fetch(currentUrl, { headers, redirect: 'manual', signal });
    if (response.status < 300 || response.status >= 400) {
      return response;
    }
    const location = response.headers.get('location');
    if (!location) {
      throw new Error(`redirect (${response.status}) without a Location header`);
    }
    currentUrl = await assertPublicUrl(new URL(location, currentUrl).toString());
  }
  throw new Error(`too many redirects (>${maxRedirects})`);
}
