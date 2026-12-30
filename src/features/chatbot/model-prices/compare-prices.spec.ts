import { comparePrice, describeChange } from './compare-prices';

describe('comparePrice()', () => {
  test.each([
    { name: 'nothing changed', current: { input: 1, output: 2 }, live: { input: 1, output: 2 }, expected: 'unchanged' },
    { name: 'a rate changed', current: { input: 1, output: 2 }, live: { input: 1.5, output: 2 }, expected: 'changed' },
    { name: 'a rate tripled', current: { input: 1 }, live: { input: 3 }, expected: 'changed' },
    { name: 'a new rate appeared', current: { input: 1 }, live: { input: 1, cacheWrite: 1.25 }, expected: 'changed' },
    { name: 'the price is not stored yet', current: {}, live: { input: 1, output: 2 }, expected: 'changed' },
    { name: 'a rate more than tripled', current: { input: 1 }, live: { input: 3.1 }, expected: 'suspicious' },
    { name: 'a rate fell to less than a third', current: { input: 1 }, live: { input: 0.3 }, expected: 'suspicious' },
    { name: 'a rate became zero', current: { input: 1 }, live: { input: 0 }, expected: 'suspicious' },
    { name: 'a used rate disappeared', current: { input: 1, output: 2 }, live: { input: 5 }, expected: 'missing' },
    { name: 'the model disappeared', current: {}, live: {}, expected: 'missing' },
  ])('should return $expected when $name', ({ current, live, expected }) => {
    expect(comparePrice(current, live)).toEqual(expected);
  });
});

describe('describeChange()', () => {
  it('should list only the rates that differ', () => {
    expect(describeChange('gpt-6-luna', { input: 0.1, output: 0.5, cachedInput: 0.01 }, { input: 0.2, output: 0.5 })).toEqual('• gpt-6-luna\n    in: $0.1 → $0.2\n    cached in: $0.01 → none');
  });
});
