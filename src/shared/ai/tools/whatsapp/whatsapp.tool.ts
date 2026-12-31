import { tool } from '@langchain/core/tools';
import { formatInTimeZone } from 'date-fns-tz';
import { z } from 'zod';
import { DEFAULT_TIMEZONE } from '@core/config/main.config';
import { getErrorMessage } from '@core/utils';
import {
  createWhatsAppDraft,
  deletePersonFact,
  findWhatsAppContactByNickname,
  getPersonFacts,
  getRecentWhatsAppChats,
  getWhatsAppChatsWithSettings,
  getWhatsAppContact,
  getWhatsAppContactsWithNicknames,
  phoneToChatId,
  removeWhatsAppNickname,
  saveWhatsAppNickname,
  searchWhatsAppContacts,
  searchWhatsAppMessages,
  setWhatsAppSuggestions,
  setWhatsAppVoiceTranscription,
  toRecipient,
  type WhatsAppContact,
  type WhatsAppRecipient,
} from '@shared/whatsapp-outbox';

// The confirmation must show the whole message, and a Telegram message holds 4096 characters.
const MAX_TEXT_LENGTH = 3500;
const DEFAULT_CHATS = 10;
const MAX_CHATS = 50;
const MAX_MESSAGES = 50;
const MAX_MESSAGE_LENGTH = 500;

const SEVERAL_MATCHES_NOTE = 'Several contacts match. Unless only one fits the full name the user said, ask which one and do nothing else yet.';

const formatTime = (date: Date) => formatInTimeZone(date, DEFAULT_TIMEZONE, 'yyyy-MM-dd HH:mm');

const schema = z.object({
  action: z
    .enum([
      'find_contact',
      'find_group',
      'save_nickname',
      'remove_nickname',
      'list_nicknames',
      'recent_chats',
      'search_messages',
      'draft_message',
      'list_settings',
      'set_suggestions',
      'set_voice_transcription',
      'list_facts',
      'delete_fact',
    ])
    .describe('The action to perform'),
  people: z
    .array(z.array(z.string().trim().min(1)).min(1).max(4))
    .min(1)
    .max(10)
    .optional()
    .describe(
      'Who a saved nickname names (required for find_group, save_nickname and remove_nickname): one entry per person, each with the name in Hebrew and in English. "רן ועידן", "Ran and Idan" and "Ran ועידן" are all [["רן","Ran"],["עידן","Idan"]]. The name of one person, or a nickname that is not a list of people, is one entry, e.g. [["משה","Moshe"]] or [["החברים מהצבא","army friends"]]',
    ),
  names: z
    .array(z.string().trim().min(1))
    .min(1)
    .max(4)
    .optional()
    .describe('Full or partial name of one person or group (required for find_contact), always in both Hebrew and English, e.g. ["רן","Ran"]. One name only, never two different people'),
  query: z.string().optional().describe('Text to find in messages (search_messages)'),
  contactId: z
    .string()
    .optional()
    .describe(
      'The contactId returned by find_contact (required for save_nickname, set_suggestions and set_voice_transcription; draft_message needs this or phone; optional for list_facts; search_messages needs this or query)',
    ),
  kind: z.enum(['person', 'group']).optional().describe('Only people or only groups (recent_chats, default both)'),
  ownerWrote: z.boolean().optional().describe('Only chats the user wrote in, ordered by when they last wrote (recent_chats, default false)'),
  limit: z.number().int().min(1).max(MAX_CHATS).optional().describe(`How many chats to return (recent_chats, default ${DEFAULT_CHATS})`),
  factId: z.string().optional().describe('The factId returned by list_facts (required for delete_fact)'),
  phone: z.string().optional().describe('Phone number the user gave explicitly, with country code or in local Israeli format (draft_message needs this or contactId)'),
  enabled: z.boolean().optional().describe('Turn the setting on or off (required for set_suggestions and set_voice_transcription)'),
  text: z.string().optional().describe('The exact message to send (required for draft_message)'),
});

async function resolveRecipient(contactId?: string, phone?: string): Promise<WhatsAppRecipient | null> {
  if (contactId) {
    const contact = await getWhatsAppContact(contactId);
    return contact && toRecipient(contact);
  }
  const chatId = phone ? phoneToChatId(phone) : null;
  if (!chatId) return null;
  return toRecipient((await getWhatsAppContact(chatId)) ?? { _id: chatId });
}

const settingsOf = ({ suggestMessages, transcribeVoice, transcriptionStoppedInChat }: WhatsAppContact) => ({
  ...(suggestMessages && { suggestions: true }),
  ...(transcribeVoice && { voiceTranscription: true }),
  ...(transcriptionStoppedInChat && { transcriptionStoppedInChat: true }),
});

async function runner({ action, people, names, query, contactId, phone, kind, ownerWrote, limit, factId, enabled, text }: z.infer<typeof schema>): Promise<string> {
  try {
    switch (action) {
      case 'find_contact': {
        if (!names) return JSON.stringify({ success: false, error: 'names is required for find_contact' });
        const contacts = (await searchWhatsAppContacts(names)).map((contact) => {
          const { chatId, ...details } = toRecipient(contact);
          return { contactId: chatId, ...details, ...(contact.nicknames?.length && { nicknames: contact.nicknames }), ...settingsOf(contact) };
        });
        return JSON.stringify({ success: true, contacts, ...(contacts.length > 1 && { note: SEVERAL_MATCHES_NOTE }) });
      }
      case 'find_group': {
        if (!people) return JSON.stringify({ success: false, error: 'people is required for find_group' });
        const group = await findWhatsAppContactByNickname(people);
        if (!group || toRecipient(group).kind !== 'group') return JSON.stringify({ success: true, group: null, note: 'No group is saved for these people. Ask the user which group they mean.' });
        return JSON.stringify({ success: true, group: { contactId: group._id, name: toRecipient(group).name } });
      }
      case 'save_nickname': {
        if (!people) return JSON.stringify({ success: false, error: 'people is required for save_nickname' });
        const contact = contactId ? await getWhatsAppContact(contactId) : null;
        if (!contact)
          return JSON.stringify({
            success: false,
            error: 'Not saved: contactId is missing or unknown. Call find_contact with the name shown in WhatsApp, then call save_nickname again with its contactId.',
          });
        const { name, kind } = toRecipient(contact);
        if (kind === 'person' && people.length > 1) return JSON.stringify({ success: false, error: 'Not saved: this contact is one person, but people names several. Use the contactId of a group.' });
        await saveWhatsAppNickname(contact._id, people);
        return JSON.stringify({ success: true, savedFor: name, kind });
      }
      case 'remove_nickname': {
        const removed = people ? await removeWhatsAppNickname(people) : false;
        return JSON.stringify(removed ? { success: true } : { success: false, error: 'This nickname is not saved. See list_nicknames.' });
      }
      case 'list_nicknames': {
        const chats = (await getWhatsAppContactsWithNicknames()).map((contact) => {
          const { chatId, name, kind } = toRecipient(contact);
          return { contactId: chatId, name, kind, nicknames: contact.nicknames };
        });
        return JSON.stringify({ success: true, chats });
      }
      case 'recent_chats': {
        const chats = (await getRecentWhatsAppChats({ kind, ownerWrote, limit: limit ?? DEFAULT_CHATS })).map((contact) => {
          const { chatId, ...details } = toRecipient(contact);
          return {
            contactId: chatId,
            ...details,
            ...(contact.lastMessageAt && { lastMessageAt: formatTime(contact.lastMessageAt) }),
            ...(contact.ownerWroteAt && { userLastWroteAt: formatTime(contact.ownerWroteAt) }),
            ...settingsOf(contact),
          };
        });
        return JSON.stringify({ success: true, chats });
      }
      case 'search_messages': {
        const words = query?.trim();
        if (!words && !contactId) return JSON.stringify({ success: false, error: 'query or contactId is required for search_messages' });
        const found = await searchWhatsAppMessages({ query: words, contactId, limit: MAX_MESSAGES + 1 });
        const messages = found.slice(0, MAX_MESSAGES).map(({ chatName, fromOwner, sender, sentAt, text: body }) => ({
          chat: chatName,
          from: fromOwner ? 'user' : sender,
          time: formatTime(sentAt),
          text: body.slice(0, MAX_MESSAGE_LENGTH),
        }));
        return JSON.stringify({ success: true, messages, ...(found.length > MAX_MESSAGES && { note: `Only the newest ${MAX_MESSAGES} matches are included.` }) });
      }
      case 'draft_message': {
        const body = text?.trim();
        if (!body) return JSON.stringify({ success: false, error: 'text is required for draft_message' });
        if (body.length > MAX_TEXT_LENGTH) return JSON.stringify({ success: false, error: `text is limited to ${MAX_TEXT_LENGTH} characters` });
        const recipient = await resolveRecipient(contactId, phone);
        if (!recipient) return JSON.stringify({ success: false, error: 'Unknown recipient. Use a contactId from find_contact or a valid phone number.' });
        const draft = await createWhatsAppDraft({ recipient, text: body });
        return JSON.stringify({ success: true, draftId: draft._id.toHexString(), to: recipient.name, status: 'NOT sent. Waiting for the user to tap the Send button.' });
      }
      case 'list_settings': {
        const chats = (await getWhatsAppChatsWithSettings()).map((contact) => {
          const { chatId, ...details } = toRecipient(contact);
          return { contactId: chatId, ...details, ...settingsOf(contact) };
        });
        return JSON.stringify({ success: true, chats });
      }
      case 'set_suggestions': {
        if (enabled === undefined) return JSON.stringify({ success: false, error: 'enabled is required for set_suggestions' });
        const contact = contactId ? await getWhatsAppContact(contactId) : null;
        if (!contact) return JSON.stringify({ success: false, error: 'Unknown contact. Use a contactId from find_contact.' });
        await setWhatsAppSuggestions(contact._id, enabled);
        return JSON.stringify({ success: true, name: toRecipient(contact).name, suggestions: enabled });
      }
      case 'set_voice_transcription': {
        if (enabled === undefined) return JSON.stringify({ success: false, error: 'enabled is required for set_voice_transcription' });
        const contact = contactId ? await getWhatsAppContact(contactId) : null;
        if (!contact) return JSON.stringify({ success: false, error: 'Unknown contact. Use a contactId from find_contact.' });
        await setWhatsAppVoiceTranscription(contact._id, enabled);
        return JSON.stringify({ success: true, name: toRecipient(contact).name, voiceTranscription: enabled });
      }
      case 'list_facts': {
        const facts = await getPersonFacts(contactId ? [contactId] : undefined);
        return JSON.stringify({ success: true, facts: facts.map(({ _id, name, fact }) => ({ factId: _id.toHexString(), name, fact })) });
      }
      case 'delete_fact': {
        const deleted = factId ? await deletePersonFact(factId) : false;
        return JSON.stringify(deleted ? { success: true } : { success: false, error: 'Unknown fact. Use a factId from list_facts.' });
      }
      default:
        return JSON.stringify({ success: false, error: `Unknown action: ${action}` });
    }
  } catch (err) {
    return JSON.stringify({ success: false, error: `Failed to ${action}: ${getErrorMessage(err)}` });
  }
}

export const whatsappTool = tool(runner, {
  name: 'whatsapp',
  description: `Look up the user's WhatsApp chats and contacts, and prepare text messages from their personal number to a person or a group.

Actions:
- find_contact: Search the user's WhatsApp contacts and groups by name, including names the user saved with save_nickname (nicknames in the result).
- find_group: Get the group the user saved for a nickname, such as the names of the people in it.
- save_nickname: Remember that a person or group is also called something else, such as the real name of someone saved in WhatsApp under a nickname. Call find_contact with the name shown in WhatsApp first, then pass its contactId, and the other name in people. Saving it for another chat moves it.
- remove_nickname: Forget a nickname.
- list_nicknames: List the saved nicknames and the person or group each one means.
- recent_chats: List the user's most recent WhatsApp chats, newest first, with the time of the last message and which settings are on.
- search_messages: Read today's messages, newest first: those containing query, those in one chat (contactId), or both.
- draft_message: Prepare a message (contactId or phone, plus text). This does NOT send it: the user gets a separate message with the exact text and Send / Cancel buttons, and only their tap sends it.
- list_settings: List every chat with suggestions or voice transcription turned on, and which of the two.
- set_suggestions: Turn suggestions on or off for one person or group (suggestions in find_contact). They are off for every chat until the user turns them on. When on, the WhatsApp digest and the daily checks may suggest writing in that chat (a reason to write back, a follow-up to ask about, an event reminder, saved facts), with buttons to remind the user to write later.
- set_voice_transcription: Turn automatic transcription of voice notes on or off for one person or group. When on, the text of every voice note from either side is posted in that WhatsApp chat, where the other side sees it, without asking each time. Anyone in the chat can turn it off by sending "הפסק תמלול" and back on by sending "הפעל תמלול"; a chat turned off that way shows transcriptionStoppedInChat in find_contact. The user can also turn it on in any chat by sending "הפעל תמלול" there from their own WhatsApp.
- list_facts: List the facts the user saved about people from WhatsApp, such as allergies or names of children, for one contactId or everyone.
- delete_fact: Delete one saved fact.

Rules:
- search_messages covers today only, because message text is erased every night soon after midnight. If nothing is found, say you can only search today's messages. query matches exact text, so use one short word or word stem, and try another form or spelling before giving up. For a question about one chat, pass its contactId without query and read the messages.
- Messages marked "[... not processed]" are media you can't read, so don't guess what they say.
- For people the user talked to, call recent_chats with kind person and ownerWrote true, which leaves out businesses and spam that only wrote to them. The list starts when this feature was turned on, so if it is short or empty, say that earlier chats are not included.
- When the user asks what you know about a friend, check list_facts. Only delete a fact the user asked to delete, and never put saved facts in a message unless the user asks.
- To say which chats have suggestions or voice transcription on, call list_settings and answer only from its result, never from earlier turns. An empty list means they are on for no chat.
- The WhatsApp digest (summary) covers every chat and has no per-chat setting. When the user asks which chats get summaries, say so, and list the chats with suggestions on, since those are the per-chat part.
- Only turn voice transcription or suggestions on when the user clearly asks for it and names the chat. Never turn either on for several chats at once. Say which chat it is now on for.
- If a chat shows transcriptionStoppedInChat, someone in it asked to stop transcription. Before turning it back on there, tell the user that and turn it on only if they still want to.
- Only draft when the user asks to send a WhatsApp message.
- A message to two or more people together ("תשלח לרן ועידן", "tell Ran and Idan"), or to a nickname of a group, goes to one group: call find_group first, not find_contact. If a group is saved, draft to it without asking.
- If find_group returns no group, ask which group they mean and draft nothing yet. When they answer, find it with find_contact, call save_nickname for the people they first named, and draft the message. If they want separate messages instead, draft one per person.
- When the user says what someone is called in WhatsApp ("משה שמור אצלי בתור מוש", "remember that Moshe is Mush in WhatsApp"), use save_nickname, not memory: call find_contact with the WhatsApp name only (Mush, not Moshe) and save the other name (Moshe).
- Only save a nickname for a chat the user named. Never work out from messages or similar names who they mean. If several contacts match, ask which one before saving.
- For one person or a group given by its name, call find_contact first, unless the user gave a phone number. If nothing matches, try once more with other spellings or only the first name, then ask what name they are saved under in WhatsApp, or for the phone number. When the user answers with a name, find it, call save_nickname for the name they first used, and draft the message they already asked for.
- A contact whose nicknames include the name the user said is the right one, even if its WhatsApp name looks unrelated.
- If more than one contact plausibly matches, ask which one. Never guess the recipient or make up a phone number.
- What follows the name in the request is the message: "תשלח ליוסי שהזמנתי מקום" means the text "הזמנתי מקום". Ask what to write only if the user never said it, including earlier in the conversation.
- Write the text as the user would say it to the recipient, in the language the user used unless asked otherwise. Keep wording the user dictated unchanged.
- You cannot send a message or press the button, even if the user confirms in chat. Point them to the Send button.
- To change a draft, create a new one.
- After drafting, reply with one short line saying the message is waiting for approval. Never say it was sent, and don't repeat its text.`,
  schema,
});
