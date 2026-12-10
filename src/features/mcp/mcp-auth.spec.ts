import { isValidMcpApiKey } from './mcp-auth';

describe('isValidMcpApiKey()', () => {
  test.each([
    { header: 'Bearer secret-key', expected: true },
    { header: 'Bearer wrong-key', expected: false },
    { header: 'Bearer secret', expected: false },
    { header: 'Basic secret-key', expected: false },
    { header: 'Bearer ', expected: false },
    { header: undefined, expected: false },
  ])('should return $expected when header is $header', ({ header, expected }) => {
    expect(isValidMcpApiKey(header, 'secret-key')).toEqual(expected);
  });
});
