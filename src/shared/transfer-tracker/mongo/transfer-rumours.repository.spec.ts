import { ObjectId } from 'mongodb';
import { getMongoCollection } from '@core/mongo';
import type { CreatePendingRumourData, PendingRumour } from '../types';
import { markPendingRumoursSent, upsertPendingRumours } from './pending-rumour.repository';
import { getSentRumourKeys } from './sent-rumour.repository';

vi.mock('@core/mongo', () => ({ getMongoCollection: vi.fn() }));

const NOW = new Date('2026-08-10T12:00:00.000Z');

function createData(overrides: Partial<CreatePendingRumourData> = {}): CreatePendingRumourData {
  return {
    chatId: 1,
    rumourId: 'player-to-lyon',
    reportedAt: new Date('2026-08-10T10:00:00.000Z'),
    summary: null,
    status: 'rumour',
    probability: 40,
    playerName: 'Player',
    playerPosition: null,
    marketValueEur: null,
    feeLabel: null,
    fromClub: 'Arsenal',
    toClub: 'Lyon',
    sourceName: null,
    sourceUrl: null,
    ...overrides,
  };
}

function createPending(overrides: Partial<PendingRumour> = {}): PendingRumour {
  return { ...createData(), _id: new ObjectId(), collectedAt: NOW, sentCount: 0, ...overrides };
}

describe('transfer rumour repositories', () => {
  const toArray = vi.fn();
  const pending = { find: vi.fn(() => ({ toArray })), bulkWrite: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() };
  const sent = { find: vi.fn(() => ({ toArray })), bulkWrite: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ now: NOW });
    vi.mocked(getMongoCollection).mockImplementation((_db, name) => (name === 'SentRumour' ? sent : pending) as never);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('upsertPendingRumours()', () => {
    async function getUpsert(rumour: CreatePendingRumourData, existing: PendingRumour[]) {
      toArray.mockResolvedValue(existing);
      await upsertPendingRumours([rumour]);
      return pending.bulkWrite.mock.calls[0][0][0].updateOne;
    }

    it('should start a new rumour with no digest appearances', async () => {
      const rumour = createData();
      expect(await getUpsert(rumour, [])).toEqual({
        filter: { chatId: 1, rumourId: 'player-to-lyon' },
        update: { $set: { ...rumour, collectedAt: NOW, sentCount: 0 } },
        upsert: true,
      });
    });

    it('should refresh a re-reported rumour without restarting its digest run', async () => {
      const { update } = await getUpsert(createData({ probability: 60 }), [createPending({ sentCount: 1 })]);
      expect(update.$set.probability).toEqual(60);
      expect(update.$set).not.toHaveProperty('sentCount');
    });

    it('should restart the digest run when the rumour reaches a new stage', async () => {
      const { update } = await getUpsert(createData({ status: 'agreed' }), [createPending({ sentCount: 1 })]);
      expect(update.$set.sentCount).toEqual(0);
    });

    it('should not confuse the same rumour stored for another chat', async () => {
      const { update } = await getUpsert(createData({ chatId: 2 }), [createPending({ chatId: 1, sentCount: 1 })]);
      expect(update.$set.sentCount).toEqual(0);
    });

    it('should not touch the collection for an empty batch', async () => {
      await upsertPendingRumours([]);
      expect(pending.bulkWrite).not.toHaveBeenCalled();
    });
  });

  describe('markPendingRumoursSent()', () => {
    it('should count a first appearance and retire a rumour on its second', async () => {
      const first = createPending({ rumourId: 'first' });
      const second = createPending({ rumourId: 'second', status: 'agreed', sentCount: 1 });

      await markPendingRumoursSent([first, second]);

      expect(pending.updateMany).toHaveBeenCalledWith({ _id: { $in: [first._id] } }, { $inc: { sentCount: 1 } });
      expect(pending.deleteMany).toHaveBeenCalledWith({ _id: { $in: [second._id] } });
      expect(sent.bulkWrite).toHaveBeenCalledWith([{ updateOne: { filter: { chatId: 1, rumourId: 'second', status: 'agreed' }, update: { $set: { completedAt: NOW } }, upsert: true } }]);
    });

    it('should keep a finished rumour queued when it could not be remembered as sent', async () => {
      sent.bulkWrite.mockRejectedValueOnce(new Error('mongo down'));

      await expect(markPendingRumoursSent([createPending({ sentCount: 1 })])).rejects.toThrow('mongo down');

      expect(pending.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('getSentRumourKeys()', () => {
    it('should key each announced stage as rumourId:status', async () => {
      toArray.mockResolvedValue([
        { rumourId: 'a', status: 'agreed' },
        { rumourId: 'a', status: 'confirmed' },
      ]);
      expect(await getSentRumourKeys(1)).toEqual(new Set(['a:agreed', 'a:confirmed']));
    });
  });
});
