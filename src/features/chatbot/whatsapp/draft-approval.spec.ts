import type { Bot, Context } from 'grammy';
import { ObjectId } from 'mongodb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendLinkedMessage, WhatsAppNotSentError } from '@services/whatsapp/linked-sender';
import { claimWhatsAppDraft, createWhatsAppDraft, getPendingWhatsAppDraft, setWhatsAppContactMuted, setWhatsAppDraftStatus, type WhatsAppDraft } from '@shared/whatsapp-outbox';
import { handleDraftCallback, handleDraftEditReply, sendDraftApprovals } from './draft-approval';
import { rewriteMessage } from './rewrite';

vi.mock('@core/config', async (original) => ({ ...(await original<typeof import('@core/config')>()), MY_USER_ID: 7 }));
vi.mock('@services/whatsapp/linked-sender', async (original) => ({ ...(await original<typeof import('@services/whatsapp/linked-sender')>()), sendLinkedMessage: vi.fn() }));
vi.mock('@shared/whatsapp-outbox', () => ({
  createWhatsAppDraft: vi.fn(),
  setWhatsAppContactMuted: vi.fn(),
  claimWhatsAppDraft: vi.fn(),
  getPendingWhatsAppDraft: vi.fn(),
  setWhatsAppDraftStatus: vi.fn(),
}));

vi.mock('./rewrite', () => ({ MAX_TEXT_LENGTH: 3500, rewriteMessage: vi.fn() }));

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
    reply: vi.fn().mockResolvedValue(true),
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

  it.each([
    { name: 'after a saved name', recipient: draft.recipient, linked: ['+972501234567'] },
    { name: 'when it is also the name', recipient: { ...draft.recipient, name: '+972501234567' }, linked: ['+972501234567'] },
    { name: 'never for a group', recipient: { chatId: '1@g.us', name: 'Family', kind: 'group' as const }, linked: [] },
  ])('should link the number to its WhatsApp chat $name', async ({ recipient, linked }) => {
    vi.mocked(getPendingWhatsAppDraft).mockResolvedValue({ ...draft, recipient });
    const { ctx, done } = tap('show');
    await done;
    const [text, { entities }] = ctx.reply.mock.calls[0];
    expect(entities.map(({ offset, length }: { offset: number; length: number }) => text.slice(offset, offset + length))).toEqual(linked);
    expect(entities.map(({ url }: { url: string }) => url)).toEqual(linked.map(() => 'https://wa.me/972501234567'));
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
    expect(ctx.editMessageText.mock.calls[0][1]).not.toHaveProperty('reply_markup');
  });

  describe('preparing a draft', () => {
    const replacement = { ...draft, _id: new ObjectId(), text: 'New text' };

    beforeEach(() => {
      vi.mocked(getPendingWhatsAppDraft).mockResolvedValue(draft);
      vi.mocked(createWhatsAppDraft).mockResolvedValue(replacement);
    });
    afterEach(() => expect(sendLinkedMessage).not.toHaveBeenCalled());

    it('should show the approval without claiming the draft', async () => {
      const { ctx, done } = tap('show');
      await done;
      expect(ctx.reply.mock.calls[0][0]).toContain('Running late');
      expect(claimWhatsAppDraft).not.toHaveBeenCalled();
    });

    it('should replace the draft when rewriting, so old buttons cannot send the new text', async () => {
      vi.mocked(rewriteMessage).mockResolvedValue('New text');
      const { ctx, done } = tap('short');
      await done;
      expect(claimWhatsAppDraft).toHaveBeenCalledWith(id, 'cancelled');
      expect(createWhatsAppDraft).toHaveBeenCalledWith({ recipient: draft.recipient, text: 'New text' });
      expect(JSON.stringify(ctx.editMessageText.mock.calls[0])).toContain(`wm:send:${replacement._id.toHexString()}`);
    });

    it('should keep the draft when rewriting fails', async () => {
      vi.mocked(rewriteMessage).mockRejectedValue(new Error('down'));
      await tap('warm').done;
      expect(claimWhatsAppDraft).not.toHaveBeenCalled();
    });

    it('should do nothing if the draft was sent while it was being rewritten', async () => {
      vi.mocked(rewriteMessage).mockResolvedValue('New text');
      vi.mocked(claimWhatsAppDraft).mockResolvedValue(null);
      const { ctx, done } = tap('warm');
      await done;
      expect(createWhatsAppDraft).not.toHaveBeenCalled();
      expect(ctx.editMessageText).not.toHaveBeenCalled();
    });

    it('should mute the contact and drop the draft', async () => {
      await tap('mute').done;
      expect(setWhatsAppContactMuted).toHaveBeenCalledWith(draft.recipient.chatId, true);
      expect(claimWhatsAppDraft).toHaveBeenCalledWith(id, 'cancelled');
    });

    it('should use a reply to the edit prompt as the new text', async () => {
      const { ctx, done } = tap('edit');
      await done;
      const prompt = ctx.reply.mock.calls[0][0];
      const reply = vi.fn();
      const message = { text: ' New text ', reply_to_message: { text: prompt, from: { id: 1 } } };
      expect(await handleDraftEditReply({ from: { id: 7 }, chat: { id: 7 }, me: { id: 1 }, message, reply } as unknown as Context)).toEqual(true);
      expect(createWhatsAppDraft).toHaveBeenCalledWith({ recipient: draft.recipient, text: 'New text' });
      expect(reply.mock.calls[0][0]).toContain('New text');
    });

    it('should leave ordinary messages to the chatbot', async () => {
      expect(await handleDraftEditReply({ from: { id: 7 }, chat: { id: 7 }, me: { id: 1 }, message: { text: 'hi' } } as unknown as Context)).toEqual(false);
    });
  });
});
