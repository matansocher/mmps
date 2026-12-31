import type { OntopoTableRequest } from './types';

const ONTOPO_URL = 'https://ontopo.com';
const PAGE_PATH = /^\/(?:[a-z]{2}\/)?(?:[a-z]{2}\/)?page\/([\w-]+)\/?$/;

export function parseOntopoPageId(rawUrl: string): string | undefined {
  if (!URL.canParse(rawUrl)) return undefined;
  const { hostname, pathname } = new URL(rawUrl);
  if (hostname !== 'ontopo.com' && hostname !== 'www.ontopo.com') return undefined;
  return pathname.match(PAGE_PATH)?.[1];
}

// Links only: Ontopo's terms forbid automated searches, so availability is left to the page itself.
export function buildOntopoBookingLink(pageId: string, { date, time, partySize }: OntopoTableRequest): string {
  const params = new URLSearchParams({ date: date.replaceAll('-', ''), time: time.replace(':', ''), size: String(partySize) });
  return `${ONTOPO_URL}/he/il/page/${pageId}?${params}`;
}
