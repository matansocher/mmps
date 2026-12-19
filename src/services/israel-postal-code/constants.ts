// B-Mikud: free lookup over Israel Post's address file. Israel Post's own lookup blocks automated requests.
export const POSTAL_CODE_SEARCH_URL = 'https://liors.co.il/api/search';
export const REQUEST_TIMEOUT_MS = 15_000;
export const MAX_RESULTS = 25; // The API never returns more than 25
export const MAX_TYPOS = 1;
