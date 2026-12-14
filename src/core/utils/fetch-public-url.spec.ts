import { lookup } from 'node:dns/promises';
import { afterEach, beforeEach, describe, expect, it, test, vi } from 'vitest';
import { assertPublicUrl, fetchPublicUrl, isPrivateIp } from './fetch-public-url';

vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }));

const resolveTo = (address: string) => [{ address, family: 4 }] as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(lookup).mockResolvedValue(resolveTo('93.184.216.34'));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('isPrivateIp()', () => {
  test.each([
    { ip: '10.0.0.1', expected: true },
    { ip: '127.0.0.1', expected: true },
    { ip: '169.254.1.1', expected: true },
    { ip: '172.16.5.4', expected: true },
    { ip: '172.31.255.255', expected: true },
    { ip: '192.168.1.1', expected: true },
    { ip: '0.0.0.0', expected: true },
    { ip: '::1', expected: true },
    { ip: 'fc00::1', expected: true },
    { ip: 'fe80::1', expected: true },
    { ip: '::ffff:127.0.0.1', expected: true },
    { ip: '::ffff:7f00:1', expected: true },
    { ip: '8.8.8.8', expected: false },
    { ip: '93.184.216.34', expected: false },
    { ip: '172.32.0.1', expected: false },
    { ip: '2606:2800:220:1::1', expected: false },
  ])('should return $expected for $ip', ({ ip, expected }) => {
    expect(isPrivateIp(ip)).toEqual(expected);
  });
});

describe('assertPublicUrl()', () => {
  test.each([{ url: 'https://example.com/a?b=1' }, { url: 'http://8.8.8.8/' }])('should accept $url', async ({ url }) => {
    expect((await assertPublicUrl(url)).href).toEqual(url);
  });

  test.each([
    { url: 'not a url' },
    { url: 'file:///etc/passwd' },
    { url: 'ftp://example.com' },
    { url: 'http://127.0.0.1' },
    { url: 'http://10.0.0.5' },
    { url: 'http://169.254.169.254/latest/meta-data' },
    { url: 'http://[::1]/' },
    { url: 'http://[::ffff:127.0.0.1]/' },
  ])('should reject $url', async ({ url }) => {
    await expect(assertPublicUrl(url)).rejects.toThrow();
  });

  it('should reject a public-looking hostname that resolves to a private address', async () => {
    vi.mocked(lookup).mockResolvedValue(resolveTo('127.0.0.1'));

    await expect(assertPublicUrl('http://public.example.com/')).rejects.toThrow('blocked address');
  });
});

describe('fetchPublicUrl()', () => {
  const redirectTo = (location: string) => new Response(null, { status: 302, headers: { location } });

  it('should follow redirects to public hosts and return the final response', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(redirectTo('/next')).mockResolvedValueOnce(new Response('ok'));
    vi.stubGlobal('fetch', fetchMock);

    const response = await fetchPublicUrl('https://example.com/start', { headers: { Accept: 'text/html' } });

    expect(await response.text()).toEqual('ok');
    expect(String(fetchMock.mock.calls[1][0])).toEqual('https://example.com/next');
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ redirect: 'manual', headers: { Accept: 'text/html' } });
  });

  it('should never request a redirect target that resolves to a private address', async () => {
    vi.mocked(lookup).mockResolvedValueOnce(resolveTo('93.184.216.34')).mockResolvedValueOnce(resolveTo('10.0.0.5'));
    const fetchMock = vi.fn().mockResolvedValueOnce(redirectTo('https://internal.example.com/'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchPublicUrl('https://example.com')).rejects.toThrow('blocked address');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('should stop after too many redirects', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => redirectTo('https://example.com/loop')),
    );

    await expect(fetchPublicUrl('https://example.com', { maxRedirects: 2 })).rejects.toThrow('too many redirects');
  });
});
