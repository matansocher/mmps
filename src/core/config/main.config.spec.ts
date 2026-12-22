import { getMyEmail } from './main.config';

describe('getMyEmail()', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('should return the trimmed email', () => {
    vi.stubEnv('MY_EMAIL', ' me@example.com ');
    expect(getMyEmail()).toEqual('me@example.com');
  });

  test.each([
    { value: '', expected: 'MY_EMAIL is not configured' },
    { value: 'secret-value', expected: 'MY_EMAIL is not a valid email address' },
  ])('should throw "$expected" without the value', ({ value, expected }) => {
    vi.stubEnv('MY_EMAIL', value);
    expect(getMyEmail).toThrow(new Error(expected));
  });
});
