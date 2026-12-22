import type { Collection } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMongoCollection } from '@core/mongo';
import { claimTranscriptionHint, isTranscriptionOff, setTranscriptionOff } from './chat-settings.repository';

vi.mock('@core/mongo', () => ({ getMongoCollection: vi.fn() }));

const CHAT_ID = 7;
const UPSERT = { upsert: true, returnDocument: 'before' };

describe('chat settings repository', () => {
  const findOne = vi.fn();
  const findOneAndUpdate = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getMongoCollection).mockReturnValue({ findOne, findOneAndUpdate } as unknown as Collection);
  });

  it.each([
    { settings: null, expected: false },
    { settings: { _id: CHAT_ID, transcriptionHintSent: true }, expected: false },
    { settings: { _id: CHAT_ID, transcriptionOff: false }, expected: false },
    { settings: { _id: CHAT_ID, transcriptionOff: true }, expected: true },
  ])('should return $expected from isTranscriptionOff() for $settings', async ({ settings, expected }) => {
    findOne.mockResolvedValue(settings);
    expect(await isTranscriptionOff(CHAT_ID)).toEqual(expected);
  });

  it.each([
    { previous: null, off: true, changed: true },
    { previous: null, off: false, changed: false },
    { previous: { transcriptionOff: true }, off: true, changed: false },
    { previous: { transcriptionOff: true }, off: false, changed: true },
    { previous: { transcriptionOff: false }, off: true, changed: true },
  ])('should save off=$off over $previous and return changed=$changed', async ({ previous, off, changed }) => {
    findOneAndUpdate.mockResolvedValue(previous);
    expect(await setTranscriptionOff(CHAT_ID, off)).toEqual(changed);
    expect(findOneAndUpdate).toHaveBeenCalledExactlyOnceWith({ _id: CHAT_ID }, { $set: { transcriptionOff: off } }, UPSERT);
  });

  it.each([
    { previous: null, claimed: true },
    { previous: { transcriptionOff: false }, claimed: true },
    { previous: { transcriptionHintSent: true }, claimed: false },
  ])('should return $claimed from claimTranscriptionHint() over $previous', async ({ previous, claimed }) => {
    findOneAndUpdate.mockResolvedValue(previous);
    expect(await claimTranscriptionHint(CHAT_ID)).toEqual(claimed);
    expect(findOneAndUpdate).toHaveBeenCalledExactlyOnceWith({ _id: CHAT_ID }, { $set: { transcriptionHintSent: true } }, UPSERT);
  });
});
