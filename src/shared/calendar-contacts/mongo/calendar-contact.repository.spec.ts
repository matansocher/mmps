import { getMongoCollection } from '@core/mongo';
import { findCalendarContactsByNames, upsertCalendarContact } from './calendar-contact.repository';

vi.mock('@core/mongo', () => ({ getMongoCollection: vi.fn() }));

describe('calendar contact repository', () => {
  const find = vi.fn(() => ({ toArray: async () => [] }));
  const updateOne = vi.fn();

  beforeEach(() => {
    find.mockClear();
    updateOne.mockClear();
    vi.mocked(getMongoCollection).mockReturnValue({ find, updateOne } as never);
  });

  it('should look names up as whole, lowercase values', async () => {
    await findCalendarContactsByNames([' Liran ', 'לירן']);
    expect(find).toHaveBeenCalledWith({ names: { $in: ['liran', 'לירן'] } });
  });

  it('should upsert by lowercase email and add the names', async () => {
    await upsertCalendarContact(' Liran@Example.com ', ['Liran']);
    expect(updateOne.mock.calls[0][0]).toEqual({ email: 'liran@example.com' });
    expect(updateOne.mock.calls[0][1].$addToSet).toEqual({ names: { $each: ['liran'] } });
    expect(updateOne.mock.calls[0][2]).toEqual({ upsert: true });
  });
});
