import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { findWhatsAppGroupByNickname, getWhatsAppGroupsWithNicknames, removeWhatsAppGroupNickname, saveWhatsAppContacts, saveWhatsAppGroupNickname } from '@shared/whatsapp-outbox';
import { CONTACTS_COLLECTION, DB_NAME } from '@shared/whatsapp-outbox/mongo/constants';
import { clearCollection, startMongoContainer, stopMongoContainer } from './helpers/mongo-container';

const RAN_AND_IDAN = [
  ['רן', 'Ran'],
  ['עידן', 'Idan'],
];

describe('whatsapp group nicknames', () => {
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

    await saveWhatsAppGroupNickname('1@g.us', RAN_AND_IDAN);
    await saveWhatsAppGroupNickname('1@g.us', [['החברים', 'the guys']]);
    await saveWhatsAppContacts([{ id: '1@g.us', savedName: 'Thursday football' }]);
    expect(await findWhatsAppGroupByNickname([['idan'], ['ran']])).toMatchObject({ _id: '1@g.us', savedName: 'Thursday football' });

    await saveWhatsAppGroupNickname('2@g.us', RAN_AND_IDAN);
    expect((await findWhatsAppGroupByNickname(RAN_AND_IDAN))?._id).toEqual('2@g.us');
    expect((await findWhatsAppGroupByNickname([['החברים']]))?._id).toEqual('1@g.us');

    expect(await removeWhatsAppGroupNickname(RAN_AND_IDAN)).toEqual(true);
    expect(await removeWhatsAppGroupNickname(RAN_AND_IDAN)).toEqual(false);
    expect((await getWhatsAppGroupsWithNicknames()).map(({ _id }) => _id)).toEqual(['1@g.us']);
  });
});
