import type { Context } from 'grammy';
import { ObjectId } from 'mongodb';
import { MY_USER_ID } from '@core/config';
import { trashEmail } from '@services/gmail';
import type { ChatbotService } from '../chatbot.service';
import { handleEmailCleanupCallback } from './proposal-approval';
import { claimCleanupProposal, markCleanupProposalTrashed, reopenCleanupProposal } from './proposal.repository';
import type { CleanupProposal } from './types';

vi.mock('@core/config', async (original) => ({ ...(await original<typeof import('@core/config')>()), MY_USER_ID: 7 }));
vi.mock('@services/gmail', () => ({ trashEmail: vi.fn() }));
vi.mock('./proposal.repository', () => ({ claimCleanupProposal: vi.fn(), markCleanupProposalTrashed: vi.fn(), reopenCleanupProposal: vi.fn() }));

const chatbotService = { recordProactiveMessage: vi.fn() } as unknown as ChatbotService;

function buildProposal(count: number): CleanupProposal {
  const emails = Array.from({ length: count }, (_, index) => ({ id: `${index}`, from: `sender-${index}@example.com`, subject: `Subject ${index}`, confidence: 0.9 }));
  return { _id: new ObjectId(), emails, status: 'processing', createdAt: new Date() };
}

async function tap(action: string, proposal: CleanupProposal, userId = 7) {
  const ctx = {
    from: { id: userId },
    callbackQuery: { data: `emailcleanup:${action}:${proposal._id.toHexString()}` },
    answerCallbackQuery: vi.fn().mockResolvedValue(true),
    editMessageText: vi.fn().mockResolvedValue(true),
  };
  await handleEmailCleanupCallback(ctx as unknown as Context, chatbotService);
  return ctx;
}

describe('handleEmailCleanupCallback()', () => {
  const proposal = buildProposal(2);

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(claimCleanupProposal).mockResolvedValue(proposal);
    vi.mocked(markCleanupProposalTrashed).mockResolvedValue(undefined);
    vi.mocked(trashEmail).mockResolvedValue('ok');
  });

  it('should trash the proposed emails when confirmed', async () => {
    const ctx = await tap('delete', proposal);

    expect(claimCleanupProposal).toHaveBeenCalledWith(proposal._id.toHexString(), 'processing');
    expect(vi.mocked(trashEmail).mock.calls).toEqual([['0'], ['1']]);
    expect(markCleanupProposalTrashed).toHaveBeenCalledWith(proposal._id);
    expect(ctx.editMessageText.mock.calls).toEqual([[expect.stringContaining('🧹 העברתי לאשפה 2 מיילים:')]]);
    expect(chatbotService.recordProactiveMessage).toHaveBeenCalledExactlyOnceWith(MY_USER_ID, expect.any(String), 'email-cleanup', { untrusted: true });
  });

  it('should leave the emails alone when kept', async () => {
    const ctx = await tap('keep', proposal);

    expect(claimCleanupProposal).toHaveBeenCalledWith(proposal._id.toHexString(), 'kept');
    expect(trashEmail).not.toHaveBeenCalled();
    expect(ctx.editMessageText.mock.calls).toEqual([[expect.stringContaining('👌 השארתי בתיבה 2 מיילים:')]]);
  });

  it('should not trash anything when the proposal was already handled', async () => {
    vi.mocked(claimCleanupProposal).mockResolvedValue(null);
    await tap('delete', proposal);
    expect(trashEmail).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'someone else taps', action: 'delete', userId: 8 },
    { name: 'the action is unknown', action: 'purge', userId: 7 },
  ])('should not claim the proposal when $name', async ({ action, userId }) => {
    await tap(action, proposal, userId);
    expect(claimCleanupProposal).not.toHaveBeenCalled();
    expect(trashEmail).not.toHaveBeenCalled();
  });

  it('should offer a retry for only the emails that failed', async () => {
    vi.mocked(trashEmail).mockRejectedValueOnce(new Error('Gmail down'));

    const ctx = await tap('delete', proposal);

    expect(reopenCleanupProposal).toHaveBeenCalledWith(proposal._id, [proposal.emails[0]]);
    expect(markCleanupProposalTrashed).not.toHaveBeenCalled();
    const [text, options] = ctx.editMessageText.mock.calls[0];
    expect(text).toContain('העברתי לאשפה מייל אחד, אבל ההעברה נכשלה עבור מייל אחד');
    expect(text).not.toContain('Subject 1');
    expect(options).toHaveProperty('reply_markup');
  });

  it('should limit concurrent Gmail trash calls to five', async () => {
    const large = buildProposal(20);
    vi.mocked(claimCleanupProposal).mockResolvedValue(large);
    let active = 0;
    let maxActive = 0;
    vi.mocked(trashEmail).mockImplementation(async (id) => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 0));
      active--;
      return id;
    });

    await tap('delete', large);

    expect(trashEmail).toHaveBeenCalledTimes(20);
    expect(maxActive).toEqual(5);
  });
});
