import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { findWhatsAppContactByNickname, getWhatsAppContactsWithNicknames, removeWhatsAppNickname, saveWhatsAppContacts, saveWhatsAppNickname, searchWhatsAppContacts } from '@shared/whatsapp-outbox';
import { CONTACTS_COLLECTION, DB_NAME } from '@shared/whatsapp-outbox/mongo/constants';
import { clearCollection, startMongoContainer, stopMongoContainer } from './helpers/mongo-container';

const RAN_AND_IDAN = [
  ['רן', 'Ran'],
  ['עידן', 'Idan'],
];

describe('whatsapp nicknames', () => {
  beforeAll(async () => {
    await startMongoContainer(DB_NAME);
  }, 30_000);

  afterEach(async () => {
    await clearCollection(DB_NAME, CONTACTS_COLLECTION);
  });

  afterAll(async () => {
    await stopMongoContainer();
  });

  it('should find, move and remove a nickname, and keep it when the group is renamed', async () => {
    await saveWhatsAppContacts([
      { id: '1@g.us', savedName: 'Football' },
      { id: '2@g.us', savedName: 'Dinner' },
    ]);

    await saveWhatsAppNickname('1@g.us', RAN_AND_IDAN);
    await saveWhatsAppNickname('1@g.us', [['החברים', 'the guys']]);
    await saveWhatsAppContacts([{ id: '1@g.us', savedName: 'Thursday football' }]);
    expect(await findWhatsAppContactByNickname([['idan'], ['ran']])).toMatchObject({ _id: '1@g.us', savedName: 'Thursday football' });

    await saveWhatsAppNickname('2@g.us', RAN_AND_IDAN);
    expect((await findWhatsAppContactByNickname(RAN_AND_IDAN))?._id).toEqual('2@g.us');
    expect((await findWhatsAppContactByNickname([['החברים']]))?._id).toEqual('1@g.us');

    expect(await removeWhatsAppNickname(RAN_AND_IDAN)).toEqual(true);
    expect(await removeWhatsAppNickname(RAN_AND_IDAN)).toEqual(false);
    expect((await getWhatsAppContactsWithNicknames()).map(({ _id }) => _id)).toEqual(['1@g.us']);
  });

  it('should search every spelling at once, and prefer whole names', async () => {
    await saveWhatsAppContacts(['קרן', 'רן כהן', 'Ran Levi', 'Miranda', 'Dana'].map((savedName) => ({ id: savedName, savedName })));
    const found = (await searchWhatsAppContacts(['רן', 'Ran'])).map(({ savedName }) => savedName);
    expect(new Set(found)).toEqual(new Set(['רן כהן', 'Ran Levi']));
    expect((await searchWhatsAppContacts(['mira'])).map(({ savedName }) => savedName)).toEqual(['Miranda']);
    expect(await searchWhatsAppContacts(['(', '.'])).toEqual([]);
  });

  it('should find a person by the real name saved for them', async () => {
    await saveWhatsAppContacts([
      { id: '1@s.whatsapp.net', savedName: 'מוש' },
      { id: '2@s.whatsapp.net', savedName: 'משה כהן' },
    ]);
    const search = async (names: string[]) => (await searchWhatsAppContacts(names)).map(({ savedName }) => savedName);

    await saveWhatsAppNickname('1@s.whatsapp.net', [['משה לוי', 'Moshe Levi']]);
    expect(await search(['moshe levi'])).toEqual(['מוש']);
    expect(await search(['משה', 'Moshe'])).toEqual(['מוש', 'משה כהן']);

    await saveWhatsAppNickname('1@s.whatsapp.net', [['משה', 'Moshe']]);
    expect(await search(['Moshe'])).toEqual(['מוש']);
    expect(await search(['משה כהן'])).toEqual(['משה כהן']);
    expect(await search(['מוש'])).toEqual(['מוש']);
  });
});
