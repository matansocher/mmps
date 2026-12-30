import type { Bot } from 'grammy';
import { clearPendingModelPrices, getCurrentPrice, loadModelPrices, saveModelPrice, savePendingModelPrice } from '@shared/ai';
import { parseLivePrices } from '../model-prices';
import { modelPricingCheck } from './model-pricing-check';

vi.mock('@shared/ai', () => ({ clearPendingModelPrices: vi.fn(), getCurrentPrice: vi.fn(), loadModelPrices: vi.fn(), saveModelPrice: vi.fn(), savePendingModelPrice: vi.fn() }));
vi.mock('../model-prices', async () => ({
  ...(await vi.importActual<typeof import('../model-prices/compare-prices')>('../model-prices/compare-prices')),
  buildPriceApprovalKeyboard: (id: string) => `keyboard-${id}`,
  parseLivePrices: vi.fn(),
}));

const sendMessage = vi.fn();
const bot = { api: { sendMessage } } as unknown as Bot;
const sentTexts = () => sendMessage.mock.calls.map(([, text]) => text);

describe('modelPricingCheck()', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    sendMessage.mockResolvedValue({});
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, text: async () => '' }));
    vi.mocked(getCurrentPrice).mockReturnValue({ input: 1, output: 2 });
    vi.mocked(savePendingModelPrice).mockResolvedValue('abc');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('should stay silent when the prices match', async () => {
    vi.mocked(parseLivePrices).mockReturnValue({ 'gpt-6-luna': { input: 1, output: 2 } });
    await modelPricingCheck(bot);
    expect(clearPendingModelPrices).toHaveBeenCalledTimes(1);
    expect(saveModelPrice).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('should save a normal change, start using it and report it', async () => {
    vi.mocked(parseLivePrices).mockReturnValue({ 'gpt-6-luna': { input: 1.5, output: 2 } });
    await modelPricingCheck(bot);
    expect(saveModelPrice).toHaveBeenCalledExactlyOnceWith('gpt-6-luna', { input: 1.5, output: 2 });
    expect(vi.mocked(loadModelPrices).mock.invocationCallOrder[1]).toBeGreaterThan(vi.mocked(saveModelPrice).mock.invocationCallOrder[0]);
    expect(sentTexts()).toEqual([expect.stringContaining('in: $1 → $1.5')]);
  });

  it('should ask before applying a suspicious change', async () => {
    vi.mocked(parseLivePrices).mockReturnValue({ 'gpt-6-luna': { input: 10, output: 2 } });
    await modelPricingCheck(bot);
    expect(saveModelPrice).not.toHaveBeenCalled();
    expect(savePendingModelPrice).toHaveBeenCalledExactlyOnceWith('gpt-6-luna', { input: 10, output: 2 });
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.stringContaining('in: $1 → $10'), { reply_markup: 'keyboard-abc' });
  });

  it('should keep the old price when it is no longer listed', async () => {
    vi.mocked(parseLivePrices).mockReturnValue({ 'gpt-6-luna': {} });
    await modelPricingCheck(bot);
    expect(saveModelPrice).not.toHaveBeenCalled();
    expect(savePendingModelPrice).not.toHaveBeenCalled();
    expect(sentTexts()).toEqual([expect.stringContaining('I kept the old ones')]);
  });

  it('should report a failed check', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }));
    await modelPricingCheck(bot);
    expect(sentTexts()).toEqual([expect.stringContaining('price check failed')]);
  });
});
