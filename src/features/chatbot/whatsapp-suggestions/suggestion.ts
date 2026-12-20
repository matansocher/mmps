import { type Bot, InlineKeyboard } from 'grammy';
import { z } from 'zod';
import { MY_USER_ID } from '@core/config';
import { createWhatsAppNudge, findSavedPeople, toRecipient, type WhatsAppRecipient } from '@shared/whatsapp-outbox';
import type { ChatbotService } from '../chatbot.service';
import { nudgeCallback, type NudgeData, nudgeKeyboard } from '../whatsapp/nudge';

const MAX_MATCHES_PER_PERSON = 3;
const MAX_BUTTONS = 6;

export type ProactiveRecorder = Pick<ChatbotService, 'recordProactiveMessage'>;

export const personSchema = z.object({
  names: z
    .array(z.string())
    .describe(
      'Ways this person may be saved in the address book: the name as written without grammatical prefixes (Hebrew "לדנה" is "דנה"), and its Hebrew and English spellings. Keep a surname if given.',
    ),
});

export async function findPerson({ names }: z.infer<typeof personSchema>): Promise<WhatsAppRecipient[]> {
  return (await findSavedPeople(names)).slice(0, MAX_MATCHES_PER_PERSON).map(toRecipient);
}

// With several recipients the owner picks one first, and then sees the same options.
export async function sendSuggestion(bot: Bot, recorder: ProactiveRecorder, reason: string, items: readonly NudgeData[]): Promise<void> {
  const nudges = await Promise.all(items.slice(0, MAX_BUTTONS).map(createWhatsAppNudge));
  const picker = new InlineKeyboard();
  for (const nudge of nudges) picker.text(`💬 Write to ${nudge.recipient.name}`, nudgeCallback('show', nudge)).row();
  await bot.api.sendMessage(MY_USER_ID, reason, { reply_markup: nudges.length === 1 ? nudgeKeyboard(nudges[0]) : picker, link_preview_options: { is_disabled: true } });
  await recorder.recordProactiveMessage(MY_USER_ID, `${reason}\nSuggested WhatsApp recipients: ${nudges.map(({ recipient }) => recipient.name).join(', ')}`, 'whatsapp-suggestion', {
    untrusted: true,
  });
}
