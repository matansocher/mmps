import { parseLivePrices } from './parse-live-prices';

const pricingDoc = `
Standard

### Standard pricing data

| Model | Short context input | Short context output | Short context cached input | Short context 30m write | Short context 12h write | Long context input | Long context output |
| --- | --- | --- | --- | --- | --- | --- | --- |
| gpt-6-luna | $0.10 | $0.50 | $0.01 | $0.125 | $0.25 | $0.20 | $0.75 |

Batch

### Batch pricing data

| Model | Short context input | Short context output |
| --- | --- | --- |
| gpt-6-luna | $0.05 | $0.25 |

Batch

### Grouped Pricing Table data

| Model | Modality | Input | Output | Cached input |
| --- | --- | --- | --- | --- |
| gpt-image-2.5-flare | Image | $4.00 | $15.00 | $1.00 |
| gpt-image-2.5-flare | Text | $2.50 | - | $0.625 |

Standard

### Grouped Pricing Table data

| Model | Modality | Input | Output | Cached input |
| --- | --- | --- | --- | --- |
| gpt-image-2.5-flare | Image | $8.00 | $30.00 | $2.00 |
| gpt-image-2.5-flare | Text | $5.00 | - | $1.25 |

Speech and transcription

### Grouped Pricing Table data

| Model | Use case | Audio input | Text input | Text output | Estimated cost |
| --- | --- | --- | --- | --- | --- |
| gpt-transcribe | Transcription | - | - | - | $0.0045 / minute |

Tools

### Grouped Pricing Table data

| Tool | Details | Pricing |
| --- | --- | --- |
| Web search | Web search (incl. images) | $10.00 / 1k calls + Search content tokens billed at model rates. |
| Web search | Web search preview (other models) | $25.00 / 1k calls + Search content tokens are free. |
`;

const livePrices = {
  'gpt-6-luna': { input: 0.1, output: 0.5, cachedInput: 0.01, cacheWrite: 0.125 },
  'gpt-image-2.5-flare': { input: 5, output: 30 },
  'gpt-transcribe': { perMinute: 0.0045 },
  'web-search': { perCall: 0.01 },
};

describe('parseLivePrices()', () => {
  it('should read the standard price of everything in use', () => {
    expect(parseLivePrices(pricingDoc)).toEqual(livePrices);
  });

  test.each([
    { name: 'a price is unavailable', from: '$0.01 |', to: '- |', expected: { ...livePrices, 'gpt-6-luna': { input: 0.1, output: 0.5, cacheWrite: 0.125 } } },
    { name: 'the standard heading is gone', from: '### Standard pricing data', to: '### Prices', expected: { ...livePrices, 'gpt-6-luna': {} } },
    { name: 'the unit changed', from: '/ minute', to: '/ hour', expected: { ...livePrices, 'gpt-transcribe': {} } },
  ])('should leave a rate out when $name', ({ from, to, expected }) => {
    expect(parseLivePrices(pricingDoc.replace(from, to))).toEqual(expected);
  });
});
