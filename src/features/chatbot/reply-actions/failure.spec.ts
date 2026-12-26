import { describeFailure, getFailureReason, parseRetryCallbackData, UnreadableFileError } from './failure';

const ID = 'a'.repeat(24);

describe('getFailureReason()', () => {
  test.each([
    { name: 'the turn deadline', err: new DOMException('The operation was aborted due to timeout', 'TimeoutError'), expected: 'timeout' },
    { name: 'an aborted run', err: new Error('Aborted'), expected: 'timeout' },
    { name: 'a slow model call', err: new Error('Request timed out.'), expected: 'timeout' },
    { name: 'a broken file', err: new UnreadableFileError('Request timed out.'), expected: 'unreadable_file' },
    { name: 'anything else', err: new Error('boom'), expected: 'unknown' },
    { name: 'a thrown string', err: 'boom', expected: 'unknown' },
  ])('should return $expected for $name', ({ err, expected }) => {
    expect(getFailureReason(err)).toEqual(expected);
  });
});

describe('describeFailure()', () => {
  it('should warn when part of the work may already be done', () => {
    expect(describeFailure('timeout', true)).toContain('ייתכן שחלק מהפעולות כבר בוצעו');
    expect(describeFailure('timeout')).not.toContain('ייתכן');
  });
});

describe('parseRetryCallbackData()', () => {
  test.each([
    { data: `retry:now:${ID}`, expected: { when: 'now', id: ID } },
    { data: `retry:later:${ID}`, expected: { when: 'later', id: ID } },
    { data: `retry:never:${ID}`, expected: null },
    { data: 'retry:now:123', expected: null },
  ])('should parse $data', ({ data, expected }) => {
    expect(parseRetryCallbackData(data)).toEqual(expected);
  });
});
