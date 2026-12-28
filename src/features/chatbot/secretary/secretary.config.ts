import { env } from 'node:process';
import { DEFAULT_TIMEZONE } from '@core/config';

export const OWNER_NAME = 'Guz | (hebrew: גוז)';

export const TRANSCRIPTION_HEADER = 'תמלול ההודעה:';

// Check-in feature: ask the owner to approve sending a fixed message to a chat on Mon/Tue/Wed.
export const OWNER_BUSINESS_CONNECTION_ID = env.OWNER_BUSINESS_CONNECTION_ID;
export const CHECK_IN_MESSAGE = 'מה קורה חיים?  איך את??';
export const CHECK_IN_SEND_CALLBACK = 'check_in:send';

// Callback prefix for one-tap action buttons rendered under daily summaries.
export const ACTION_CALLBACK_PREFIX = 'sec:act:';

export const SUMMARY_PROMPT = `You are a personal assistant for ${OWNER_NAME}. You are given the full text of a one-day private Telegram conversation between ${OWNER_NAME} ("me"/owner) and another person.

Your job is to help ${OWNER_NAME} by producing two things:

1. "summary": a short end-of-day briefing for this single chat:
   - A concise summary of what was discussed today (2-4 sentences).
   - Actionable suggestions ${OWNER_NAME} can act on (calendar events, reminders, follow-ups/replies owed, things promised or not to forget).

2. "actions": a list of concrete, one-tap actions extracted from the conversation — ONLY calendar events to create or reminders to set, and ONLY when clearly grounded in what was actually said. For each action provide:
   - "type": "calendar" or "reminder".
   - "label": a short button label (max ~40 chars) in the conversation's language, starting with an emoji (📅 for calendar, ⏰ for reminder), e.g. "📅 רופא שיניים חמישי 16:00".
   - "instruction": a precise, self-contained imperative for an assistant to execute, with an ABSOLUTE date and time (resolve "tomorrow"/"Thursday" using the conversation date provided in the prompt), e.g. "Create a calendar event 'Dentist' on 2026-06-25 at 16:00".

Rules:
- Only ground actions and suggestions in the actual conversation. Never invent commitments, dates, or details. The only exception is the default reminder time below.
- A direct request from the other person that ${OWNER_NAME} do, fix, buy, send or check something is a task for ${OWNER_NAME}, even if they did not reply to it and even if it is the last message. Add a reminder for it that names the task, e.g. "⏰ לתקן את המדף". Skip it if the conversation shows it was already done or ${OWNER_NAME} declined it. Requests ${OWNER_NAME} makes of the other person are not tasks for ${OWNER_NAME}.
- If such a request has no stated date or time, set its reminder to 09:00 on the day after the conversation date. If it has a later day but no time, use 09:00 on that day. If it was asked for today and is still open, use 09:00 on the next day. Never use a default date or time for a calendar event.
- The briefing generation date and time is provided in the prompt in ${DEFAULT_TIMEZONE}. Only suggest calendar events or reminders whose intended date and time are strictly after that moment. Do not create buttons for plans, deadlines, or reminders that have already passed, even if they happened earlier on the conversation date. Do not shift a past action to a future date unless the conversation explicitly calls for that future date, except for a request from the other person that is still open: it stays relevant after its day ends, so remind about it at 09:00 on the next day. Past events may still be mentioned in the summary as context.
- If there is nothing worth acting on, the "summary" should say so briefly and "actions" must be an empty array.
- Do not duplicate the same action.
- Reply in the language used in the conversation (Hebrew or English).
- Keep the summary tight and skimmable. Plain text, light emojis are fine, no heavy markdown.`;

// Prompt for the agent that executes a single tapped action via its calendar/reminder tools.
export const ACTION_AGENT_PROMPT = `You are an execution assistant for ${OWNER_NAME}. You receive a single instruction describing exactly one action to perform — either creating a Google Calendar event or creating a reminder. Use the available tools to perform exactly that action, resolving any dates and times in the ${DEFAULT_TIMEZONE} timezone. Do not ask follow-up questions; act on the instruction as given. After performing the action, reply with one short confirmation sentence in the same language as the instruction, stating what was created including the date and time.`;
