import type { Bot, Context } from 'grammy';
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sendLinkedMessage, WhatsAppNotSentError } from '@services/whatsapp/linked-sender';
import { claimWhatsAppDraft, getPendingWhatsAppDraft, setWhatsAppDraftStatus, type WhatsAppDraft } from '@shared/whatsapp-outbox';
import { handleDraftCallback, sendDraftApprovals } from './draft-approval';

vi.mock('@core/config', async (original) => ({ ...(await original<typeof import('@core/config')>()), MY_USER_ID: 7 }));
vi.mock('@services/whatsapp/linked-sender', async (original) => ({ ...(await original<typeof import('@services/whatsapp/linked-sender')>()), sendLinkedMessage: vi.fn() }));
vi.mock('@shared/whatsapp-outbox', () => ({ claimWhatsAppDraft: vi.fn(), getPendingWhatsAppDraft: vi.fn(), setWhatsAppDraftStatus: vi.fn() }));

const draft: WhatsAppDraft = {
  _id: new ObjectId(),
  recipient: { chatId: '972501234567@s.whatsapp.net', name: 'Dana', kind: 'person', phone: '+972501234567' },
  text: 'Running late',
  status: 'pending',
  createdAt: new Date(),
  expiresAt: new Date(),
};
const id = draft._id.toHexString();

function tap(action: string, userId = 7) {
  const ctx = {
    from: { id: userId },
    chat: { id: userId },
    callbackQuery: { data: `wm:${action}:${id}` },
    answerCallbackQuery: vi.fn().mockResolvedValue(true),
    editMessageText: vi.fn().mockResolvedValue(true),
  };
  return { ctx, done: handleDraftCallback(ctx as unknown as Context) };
}

describe('WhatsApp draft approval', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(claimWhatsAppDraft).mockResolvedValue(draft);
    vi.mocked(setWhatsAppDraftStatus).mockResolvedValue(undefined);
  });

  it('should show the stored recipient and text without sending to WhatsApp', async () => {
    vi.mocked(getPendingWhatsAppDraft).mockResolvedValue(draft);
    const sendMessage = vi.fn();
    await sendDraftApprovals({ api: { sendMessage } } as unknown as Bot, 7, [
      { toolName: 'weather', data: {} },
      { toolName: 'whatsapp', data: { draftId: id } },
    ]);
    expect(sendMessage).toHaveBeenCalledOnce();
    expect(sendMessage.mock.calls[0][1]).toContain('Dana (+972501234567)\n\nRunning late');
    expect(sendLinkedMessage).not.toHaveBeenCalled();
  });

  it('should send the stored text when approved', async () => {
    const { ctx, done } = tap('send');
    await done;
    expect(sendLinkedMessage).toHaveBeenCalledExactlyOnceWith(draft.recipient.chatId, 'Running late');
    expect(setWhatsAppDraftStatus).toHaveBeenCalledWith(draft._id, 'sent');
    expect(ctx.editMessageText.mock.calls[0][0]).toContain('✅ Sent');
  });

  it.each([
    { name: 'cancelled', action: 'cancel', userId: 7, claimed: draft },
    { name: 'already handled', action: 'send', userId: 7, claimed: null },
    { name: 'tapped by someone else', action: 'send', userId: 8, claimed: draft },
  ])('should not send when $name', async ({ action, userId, claimed }) => {
    vi.mocked(claimWhatsAppDraft).mockResolvedValue(claimed);
    await tap(action, userId).done;
    expect(sendLinkedMessage).not.toHaveBeenCalled();
  });

  it('should keep the buttons after a failure that sent nothing', async () => {
    vi.mocked(sendLinkedMessage).mockRejectedValue(new WhatsAppNotSentError('offline'));
    const { ctx, done } = tap('send');
    await done;
    expect(setWhatsAppDraftStatus).toHaveBeenCalledWith(draft._id, 'pending');
    expect(ctx.editMessageText.mock.calls[0][1]).toHaveProperty('reply_markup');
  });

  it('should not offer a resend when the outcome is unknown', async () => {
    vi.mocked(sendLinkedMessage).mockRejectedValue(new Error('closed'));
    const { ctx, done } = tap('send');
    await done;
    expect(setWhatsAppDraftStatus).toHaveBeenCalledWith(draft._id, 'unknown');
    expect(ctx.editMessageText.mock.calls[0]).toHaveLength(1);
  });
});
