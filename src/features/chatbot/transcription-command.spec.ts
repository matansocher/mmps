import { describe, expect, it } from 'vitest';
import { parseTranscriptionCommand } from './transcription-command';

describe('parseTranscriptionCommand()', () => {
  it.each([
    { text: 'הפסק תמלול', expected: 'stop' },
    { text: '  הפסק   תמלול!! ', expected: 'stop' },
    { text: 'הפעל תמלול', expected: 'resume' },
    { text: 'הפעל\nתמלול.', expected: 'resume' },
    { text: '\u200Fהפעל תמלול', expected: 'resume' },
    { text: '\u202Bהפסק תמלול\u202C', expected: 'stop' },
    { text: 'הפסק תמלול\u200F!', expected: 'stop' },
    { text: 'בבקשה הפסק תמלול עכשיו', expected: null },
    { text: 'הפסק תמלול עכשיו', expected: null },
    { text: '', expected: null },
  ])('should return $expected for $text', ({ text, expected }) => {
    expect(parseTranscriptionCommand(text, new Date())).toEqual(expected);
  });

  it.each([
    { minutes: 14, expected: 'stop' },
    { minutes: 16, expected: null },
  ])('should return $expected for a message from $minutes minutes ago', ({ minutes, expected }) => {
    expect(parseTranscriptionCommand('הפסק תמלול', new Date(Date.now() - minutes * 60_000))).toEqual(expected);
  });
});
