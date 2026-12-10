import { extractMcpApiKey, isValidMcpApiKey } from './mcp-auth';

describe('extractMcpApiKey()', () => {
  test.each([
    { authorization: 'Bearer secret-key', xApiKey: undefined, expected: 'secret-key' },
    { authorization: 'bearer secret-key', xApiKey: undefined, expected: 'secret-key' },
    { authorization: 'secret-key', xApiKey: undefined, expected: 'secret-key' },
    { authorization: undefined, xApiKey: 'secret-key', expected: 'secret-key' },
    { authorization: undefined, xApiKey: undefined, expected: undefined },
  ])('should return $expected for authorization=$authorization x-api-key=$xApiKey', ({ authorization, xApiKey, expected }) => {
    expect(extractMcpApiKey(authorization, xApiKey)).toEqual(expected);
  });
});

describe('isValidMcpApiKey()', () => {
  test.each([
    { token: 'secret-key', expected: true },
    { token: 'wrong-key', expected: false },
    { token: '', expected: false },
    { token: undefined, expected: false },
  ])('should return $expected when token is $token', ({ token, expected }) => {
    expect(isValidMcpApiKey(token, 'secret-key')).toEqual(expected);
  });
});
