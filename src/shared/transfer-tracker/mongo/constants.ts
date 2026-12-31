export const DB_NAME = 'Chatbot';

// Each rumour stage appears in this many consecutive digests before it is retired,
// so a deal is not missed if one evening's message goes unread.
export const MAX_DIGEST_SENDS = 2;

// A queued rumour that has not been refreshed for this long is old news and is dropped, e.g. after
// the schedulers were off for a while. Longer than a full run of digests.
export const PENDING_RUMOUR_TTL_SECONDS = 3 * 24 * 60 * 60; // 3 days

// How long a retired rumour stage is remembered, to suppress re-announcing it.
export const SENT_RUMOUR_TTL_SECONDS = 120 * 24 * 60 * 60; // 120 days
