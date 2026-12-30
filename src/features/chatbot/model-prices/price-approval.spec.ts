import type { Context } from 'grammy';
import { approvePendingModelPrice, dismissPendingModelPrice, loadModelPrices } from '@shared/ai';
import { handleModelPriceCallback } from './price-approval';

vi.mock('@core/config', async (original) => ({ ...(await original<typeof import('@core/config')>()), MY_USER_ID: 7 }));
vi.mock('@services/telegram', () => ({ buildInlineKeyboard: vi.fn() }));
vi.mock('@shared/ai', () => ({ approvePendingModelPrice: vi.fn(), dismissPendingModelPrice: vi.fn(), loadModelPrices: vi.fn() }));

const ID = '0123456789abcdef';
const price = { _id: 'gpt-6-luna', rates: { input: 1 }, updatedAt: new Date() };

async function tap(action: string, userId = 7) {
  const ctx = {
    from: { id: userId },
    callbackQuery: { data: `modelprice:${action}:${ID}` },
    answerCallbackQuery: vi.fn().mockResolvedValue(true),
    editMessageText: vi.fn().mockResolvedValue(true),
  };
  await handleModelPriceCallback(ctx as unknown as Context);
  return ctx;
}

describe('handleModelPriceCallback()', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(approvePendingModelPrice).mockResolvedValue(price);
    vi.mocked(dismissPendingModelPrice).mockResolvedValue(price);
  });

  it('should start using an approved price', async () => {
    const ctx = await tap('approve');
    expect(approvePendingModelPrice).toHaveBeenCalledExactlyOnceWith(ID);
    expect(loadModelPrices).toHaveBeenCalledTimes(1);
    expect(ctx.editMessageText).toHaveBeenCalledWith(expect.stringContaining('the new price is in use'));
  });

  it('should keep the old price when ignored', async () => {
    const ctx = await tap('ignore');
    expect(dismissPendingModelPrice).toHaveBeenCalledExactlyOnceWith(ID);
    expect(approvePendingModelPrice).not.toHaveBeenCalled();
    expect(ctx.editMessageText).toHaveBeenCalledWith(expect.stringContaining('kept the old price'));
  });

  it('should not change the message when the price is no longer pending', async () => {
    vi.mocked(approvePendingModelPrice).mockResolvedValue(null);
    const ctx = await tap('approve');
    expect(loadModelPrices).not.toHaveBeenCalled();
    expect(ctx.editMessageText).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'someone else taps', action: 'approve', userId: 8 },
    { name: 'the action is unknown', action: 'delete', userId: 7 },
  ])('should do nothing when $name', async ({ action, userId }) => {
    await tap(action, userId);
    expect(approvePendingModelPrice).not.toHaveBeenCalled();
    expect(dismissPendingModelPrice).not.toHaveBeenCalled();
  });
});
