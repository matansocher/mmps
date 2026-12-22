import { describe, expect, it } from 'vitest';
import { parseTranscriptionCommand } from './transcription-command';

describe('parseTranscriptionCommand()', () => {
  it.each([
    { text: 'עצור תמלול', expected: 'stop' },
    { text: '  עצור   תמלול!! ', expected: 'stop' },
    { text: 'הפעל תמלול', expected: 'resume' },
    { text: 'הפעל\nתמלול.', expected: 'resume' },
    { text: 'אל תעצור תמלול בבקשה', expected: null },
    { text: 'עצור תמלול עכשיו', expected: null },
    { text: '', expected: null },
  ])('should return $expected for $text', ({ text, expected }) => {
    expect(parseTranscriptionCommand(text, new Date())).toEqual(expected);
  });

  it.each([
    { minutes: 14, expected: 'stop' },
    { minutes: 16, expected: null },
  ])('should return $expected for a message from $minutes minutes ago', ({ minutes, expected }) => {
    expect(parseTranscriptionCommand('עצור תמלול', new Date(Date.now() - minutes * 60_000))).toEqual(expected);
  });
});
