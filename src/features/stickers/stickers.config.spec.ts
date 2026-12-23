import { getStickersConfig } from './stickers.config';

const CONTACTS = '{"972500000001":"Dana"}';
const OWNER = '972500000009';

describe('getStickersConfig()', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('should parse the contacts and the owner phone', () => {
    vi.stubEnv('STICKERS_CONTACTS', CONTACTS);
    vi.stubEnv('STICKERS_OWNER_PHONE', OWNER);
    expect(getStickersConfig()).toEqual({ contacts: { '972500000001': 'Dana' }, ownerPhone: OWNER });
  });

  test.each([
    { name: 'missing contacts', contacts: '', owner: OWNER, expected: 'STICKERS_CONTACTS is not configured' },
    { name: 'contacts that are not JSON', contacts: '972500000001=Dana', owner: OWNER, expected: 'STICKERS_CONTACTS must be' },
    { name: 'contacts that are an array', contacts: '["972500000001"]', owner: OWNER, expected: 'STICKERS_CONTACTS must be' },
    { name: 'no contacts', contacts: '{}', owner: OWNER, expected: 'STICKERS_CONTACTS must be' },
    { name: 'a contact phone with a plus', contacts: '{"+972500000001":"Dana"}', owner: OWNER, expected: 'STICKERS_CONTACTS must be' },
    { name: 'a contact phone in local format', contacts: '{"0500000001":"Dana"}', owner: OWNER, expected: 'STICKERS_CONTACTS must be' },
    { name: 'an empty contact name', contacts: '{"972500000001":" "}', owner: OWNER, expected: 'STICKERS_CONTACTS must be' },
    { name: 'a missing owner', contacts: CONTACTS, owner: '', expected: 'STICKERS_OWNER_PHONE is not configured' },
    { name: 'an owner phone with a plus', contacts: CONTACTS, owner: '+972500000009', expected: 'STICKERS_OWNER_PHONE must be' },
  ])('should throw without leaking the value on $name', ({ contacts, owner, expected }) => {
    vi.stubEnv('STICKERS_CONTACTS', contacts);
    vi.stubEnv('STICKERS_OWNER_PHONE', owner);
    expect(getStickersConfig).toThrow(expected);
    expect(getStickersConfig).not.toThrow(/\d{4}|Dana/);
  });
});
