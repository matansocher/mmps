import { describe, expect, it, vi } from 'vitest';
import { contactUpdate, createContactRecorder, groupUpdate, messageSenderUpdate } from './linked-contacts';

const PHONE = '972501234567@s.whatsapp.net';

describe('linked contacts', () => {
  it('should file a person under their phone number when both ids are known', () => {
    expect(contactUpdate({ id: '99@lid', phoneNumber: PHONE, name: 'Dana' })).toEqual({ id: PHONE, savedName: 'Dana' });
    expect(messageSenderUpdate({ key: { remoteJid: '99@lid', remoteJidAlt: PHONE, fromMe: false }, pushName: 'dana' })).toEqual({ id: PHONE, pushName: 'dana' });
  });

  it('should ignore own messages, group messages and nameless contacts', () => {
    expect(messageSenderUpdate({ key: { remoteJid: PHONE, fromMe: true }, pushName: 'Me' })).toBeUndefined();
    expect(messageSenderUpdate({ key: { remoteJid: '1@g.us', fromMe: false }, pushName: 'Dana' })).toBeUndefined();
    expect(contactUpdate({ id: PHONE })).toBeUndefined();
    expect(groupUpdate({ id: '1@g.us', subject: 'Family' })).toEqual({ id: '1@g.us', savedName: 'Family' });
  });

  it('should only store changed contacts, and retry after a failed write', async () => {
    const store = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(undefined);
    const record = createContactRecorder(store);
    const contact = { id: PHONE, pushName: 'Dana' };
    await expect(record([contact])).rejects.toThrow('down');
    await record([contact]);
    await record([contact, undefined]);
    expect(store).toHaveBeenCalledTimes(2);
  });
});
