import { type Bot, InlineKeyboard } from 'grammy';
import { z } from 'zod';
import { MY_USER_ID } from '@core/config';
import { createWhatsAppDraft, findSavedPeople, toRecipient, type WhatsAppRecipient } from '@shared/whatsapp-outbox';
import type { ChatbotService } from '../chatbot.service';
import { draftCallback } from '../whatsapp/draft-approval';

const MAX_MATCHES_PER_PERSON = 3;
const MAX_BUTTONS = 6;

export type ProactiveRecorder = Pick<ChatbotService, 'recordProactiveMessage'>;
export type SuggestedMessage = { readonly recipient: WhatsAppRecipient; readonly text: string };

export const personSchema = z.object({
  names: z
    .array(z.string())
    .describe(
      'Ways this person may be saved in the address book: the name as written without grammatical prefixes (Hebrew "לדנה" is "דנה"), and its Hebrew and English spellings. Keep a surname if given.',
    ),
});

export const MESSAGE_STYLE = `Write messages as the owner would on WhatsApp: first person, short, warm and casual, no signature. Always write them in Hebrew, whatever the language of the input; names and places may stay as written. Never invent facts, plans, times or answers. Avoid forms that assume the gender of the owner or the recipient.`;

export async function findPerson({ names }: z.infer<typeof personSchema>): Promise<WhatsAppRecipient[]> {
  return (await findSavedPeople(names)).slice(0, MAX_MATCHES_PER_PERSON).map(toRecipient);
}

// Starts as buttons only: the owner picks one before seeing the draft, and sending is a separate tap.
export async function sendSuggestion(bot: Bot, recorder: ProactiveRecorder, reason: string, messages: readonly SuggestedMessage[]): Promise<void> {
  const drafts = await Promise.all(messages.slice(0, MAX_BUTTONS).map(createWhatsAppDraft));
  const keyboard = new InlineKeyboard();
  for (const draft of drafts) keyboard.text(`${draft.recipient.kind === 'group' ? '👥' : '💬'} Write to ${draft.recipient.name}`, draftCallback('show', draft)).row();
  if (drafts.length === 1) keyboard.text(`🔕 Don't suggest for ${drafts[0].recipient.name}`, draftCallback('mute', drafts[0]));
  await bot.api.sendMessage(MY_USER_ID, reason, { reply_markup: keyboard, link_preview_options: { is_disabled: true } });
  await recorder.recordProactiveMessage(MY_USER_ID, `${reason}\nSuggested WhatsApp recipients: ${drafts.map(({ recipient }) => recipient.name).join(', ')}`, 'whatsapp-suggestion');
}
