import { addDays, subHours } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { type Bot, GrammyError } from 'grammy';
import { ObjectId } from 'mongodb';
import { createHash, randomUUID } from 'node:crypto';
import { DEFAULT_TIMEZONE, MY_USER_ID } from '@core/config';
import { Logger } from '@core/utils';
import { listEvents } from '@services/google-calendar';
import { getPersonFacts, getWhatsAppContact, hasWhatsAppFollowUp, setWhatsAppRepliesChecked } from '@shared/whatsapp-outbox';
import { buildActionsKeyboard } from '../secretary/secretary-action.service';
import { isFutureSuggestion, isSelectableSuggestion, suggestionLabel, WHATSAPP_ACTION_PREFIX } from './actions';
import { type BriefingPage, buildBriefing, type CalendarEntry, earlierTranscripts } from './briefing';
import { digestScreen } from './digest-view';
import {
  approvalActions,
  digestDay,
  type DigestJob,
  digestJobs,
  digestViews,
  eraseDigestedBefore,
  getDigestedMessages,
  getOrStartDigest,
  markBatchDigested,
  readBatch,
  RETENTION_DAYS,
  shiftDay,
} from './digest.repository';
import { findIdea } from './idea';

const logger = new Logger('chatbot:whatsapp-digest');
const BUILD_LEASE_MS = 15 * 60_000;
const CALENDAR_DAYS = 60;
const MAX_CALENDAR_EVENTS = 100;

function getChangedAt({ _id, changedAt }: DigestJob): Date {
  if (!changedAt) throw new Error(`WhatsApp digest ${_id} has no change time`);
  return changedAt;
}

// The last digest of a day goes out after midnight, so a time would look wrong next to its date.
function getDigestLabel(job: DigestJob): string {
  const changedAt = getChangedAt(job);
  return digestDay(changedAt) === job._id ? `${job._id} · ${formatInTimeZone(changedAt, DEFAULT_TIMEZONE, 'HH:mm')}` : job._id;
}

function getPlan({ _id, pages, page }: DigestJob) {
  const current = page === undefined ? undefined : pages?.[page];
  if (!pages || page === undefined || !current) throw new Error(`WhatsApp digest ${_id} has no page to deliver`);
  return { pages, page, current };
}

function approvals(job: DigestJob) {
  const { page, current } = getPlan(job);
  if (current.recaps) return [];
  return current.actions.map((action, i) => {
    const id = createHash('sha256').update(`${job.token}:${page}:${i}`).digest('hex').slice(0, 24);
    return {
      _id: new ObjectId(id),
      shortId: `wa${id}`,
      type: action.type,
      instruction: `${WHATSAPP_ACTION_PREFIX}${JSON.stringify(action)}`,
      label: suggestionLabel(action),
      ownerChatId: MY_USER_ID,
      status: 'pending' as const,
      createdAt: getChangedAt(job),
      whatsAppExpiresAt: job.expiresAt,
    };
  });
}

// The digest is still useful without the calendar; the worst case is suggesting an event that already exists.
async function getCalendar(now: Date): Promise<CalendarEntry[]> {
  try {
    const events = await listEvents({ timeMin: now.toISOString(), timeMax: addDays(now, CALENDAR_DAYS).toISOString(), maxResults: MAX_CALENDAR_EVENTS });
    return (events ?? [])
      .filter(({ status }) => status !== 'cancelled')
      .map(({ summary, start }) => ({
        title: (summary ?? '').slice(0, 100),
        start: start.dateTime ? formatInTimeZone(start.dateTime, DEFAULT_TIMEZONE, 'yyyy-MM-dd HH:mm') : (start.date ?? ''),
      }));
  } catch {
    logger.warn('Calendar unavailable; the WhatsApp digest may suggest events that already exist.');
    return [];
  }
}

async function withoutMuted<T extends { readonly contactId: string }>(items: readonly T[] = []): Promise<T[]> {
  return (await Promise.all(items.map(async (item) => ((await getWhatsAppContact(item.contactId))?.muted ? [] : [item])))).flat();
}

// Drops suggestions for muted contacts, and follow-ups the owner already asked for.
async function withoutUnwanted(page: BriefingPage): Promise<BriefingPage> {
  const [messages, facts, candidates] = await Promise.all([withoutMuted(page.messages), withoutMuted(page.facts), withoutMuted(page.followUps)]);
  const followUps = await Promise.all(candidates.map(async (item) => ((await hasWhatsAppFollowUp(item.contactId, item.date)) ? [] : [item])));
  return { ...page, messages, facts, followUps: followUps.flat() };
}

type Batch = Awaited<ReturnType<typeof readBatch>>;

async function getKnownFacts(batch: Batch): Promise<Map<string, string[]>> {
  const known = new Map<string, string[]>();
  for (const { chatId, fact } of await getPersonFacts([...new Set(batch.map(({ chatId, contactId }) => contactId ?? chatId))])) known.set(chatId, [...(known.get(chatId) ?? []), fact]);
  return known;
}

async function getEarlierMessages(day: string, batch: Batch): Promise<Map<string, string>> {
  const chatIds = new Set(batch.flatMap(({ chatId, contactId }) => (contactId ? [chatId, contactId] : [chatId])));
  return earlierTranscripts(await getDigestedMessages(day, [...chatIds]));
}

// Keeps the reply suggestions, which run soon after the digest, from suggesting the same message again.
async function skipReplySuggestions(pages: readonly BriefingPage[], batch: Batch): Promise<void> {
  await Promise.all(
    pages
      .flatMap(({ messages }) => messages ?? [])
      .map(async ({ contactId }) => {
        const times = batch.filter((row) => (row.contactId ?? row.chatId) === contactId).map(({ sentAt }) => sentAt.getTime());
        if (times.length) await setWhatsAppRepliesChecked(contactId, new Date(Math.max(...times)));
      }),
  );
}

async function build(job: DigestJob, until: Date) {
  const token = randomUUID();
  const jobs = digestJobs();
  const claim = await jobs.updateOne({ _id: job._id, state: job.state, token: job.token ?? null }, { $set: { state: 'building', token, changedAt: new Date() } });
  if (!claim.modifiedCount) return false;
  const filter = { _id: job._id, state: 'building' as const, token };
  try {
    const batch = await readBatch(job._id, until);
    if (!batch.length) {
      await jobs.updateOne(filter, { $set: { state: 'idle' } });
      return false;
    }
    const now = new Date();
    const calendar = await getCalendar(now);
    const [knownFacts, earlier] = await Promise.all([getKnownFacts(batch), getEarlierMessages(job._id, batch)]);
    const briefing = await buildBriefing(job._id, batch, now, undefined, calendar, knownFacts, earlier);
    const pages = await Promise.all(
      briefing.map(async ({ chats, ...content }) => {
        const page = await withoutUnwanted(content);
        const idea = !job.hasIdea ? await findIdea(chats, page, calendar, now) : undefined;
        const [allowed] = idea?.kind === 'message' ? await withoutMuted([idea]) : [idea];
        return { ...page, ...(allowed && { idea: allowed }) };
      }),
    );
    if (!pages.length) throw new Error('Empty WhatsApp plan');
    await skipReplySuggestions(pages, batch);
    const persisted = await jobs.updateOne(filter, { $set: { state: 'ready', ids: batch.map((m) => m._id), pages, page: 0, ...(pages.some(({ idea }) => idea) && { hasIdea: true }) } });
    return persisted.modifiedCount > 0;
  } catch (err) {
    await jobs.updateOne(filter, { $set: { state: 'idle' } });
    throw err;
  }
}

function hasSuggestions({ actions, messages, followUps, facts, idea }: BriefingPage): boolean {
  return Boolean(messages?.length || followUps?.length || facts?.length || idea) || actions.some((action) => isSelectableSuggestion(action, new Date()));
}

async function deliver(bot: Bot, job: DigestJob) {
  const jobs = digestJobs();
  const { pages, page, current } = getPlan(job);
  const filter = { _id: job._id, page, token: job.token };
  // Nothing needs the owner, so the messages count as covered without sending anything.
  if (current.recaps && !hasSuggestions(current)) {
    const skipped = await jobs.updateOne({ ...filter, state: 'ready' }, { $set: { state: 'accepted' } });
    return skipped.modifiedCount > 0;
  }
  const records = approvals(job).filter((_, index) => isFutureSuggestion(current.actions[index], new Date()));
  // Set up retry-safe owner approvals before entering the ambiguous external-send interval.
  if (records.length) await approvalActions().bulkWrite(records.map((record) => ({ updateOne: { filter: { _id: record._id }, update: { $setOnInsert: record }, upsert: true } })));
  const keyboard = records.length ? buildActionsKeyboard(records) : undefined;
  const part = job.sentParts + page + 1;
  const text = `סיכום WhatsApp · ${job._id}${part > 1 || pages.length > 1 ? ` · חלק ${part}` : ''}\n\n${current.text}`;
  let screen: ReturnType<typeof digestScreen> | undefined;
  if (current.recaps) {
    const view = {
      _id: createHash('sha256').update(`${job.token}:${page}`).digest('hex').slice(0, 24),
      day: getDigestLabel(job),
      expiresAt: job.expiresAt,
      actions: current.actions.filter((action) => isSelectableSuggestion(action, new Date())),
      recaps: current.recaps,
      messages: current.messages ?? [],
      followUps: current.followUps ?? [],
      facts: current.facts ?? [],
      ...(current.idea && { idea: current.idea }),
    };
    const saved = await digestViews().findOneAndUpdate({ _id: view._id }, { $setOnInsert: view }, { upsert: true, returnDocument: 'after' });
    if (!saved) throw new Error(`Failed to save the WhatsApp digest view of ${job._id}`);
    screen = digestScreen(saved);
  }
  const claim = await jobs.updateOne({ ...filter, state: 'ready' }, { $set: { state: 'sending', changedAt: new Date() } });
  if (!claim.modifiedCount) return false;
  let id: number;
  try {
    const result = await bot.api.sendMessage(MY_USER_ID, screen?.text ?? text, screen?.options ?? { reply_markup: keyboard, link_preview_options: { is_disabled: true } });
    id = result.message_id;
  } catch (err) {
    // A timeout, transport error or 5xx may follow acceptance. Never guess and resend.
    const rejected = err instanceof GrammyError && err.error_code >= 400 && err.error_code < 500;
    await jobs.updateOne({ ...filter, state: 'sending' }, { $set: { state: rejected ? 'ready' : 'unknown' } });
    if (!rejected) logger.error(`WhatsApp digest ${job._id} part ${part}: Telegram acceptance unknown; inspect the owner's chat before reconciling.`);
    throw err;
  }
  await jobs.updateOne({ ...filter, state: 'sending' }, { $set: { state: 'accepted', telegramId: id } });
  return true;
}

async function runDay(bot: Bot, day: string, until: Date) {
  let job = await getOrStartDigest(day);
  while (job) {
    const filter = { _id: day, token: job.token, state: job.state, page: job.page };
    if (job.state === 'sending' || job.state === 'unknown') {
      if (job.state === 'unknown' || Date.now() - getChangedAt(job).getTime() > BUILD_LEASE_MS) {
        logger.error(`WhatsApp digest ${day}, page ${job.page}, state ${job.state}: manual reconciliation required. If present set state=accepted and telegramId, otherwise set state=ready.`);
      }
      return;
    }
    if (job.state === 'accepted') {
      const { pages, page } = getPlan(job);
      const ids = approvals(job).map((a) => a._id);
      if (ids.length) await approvalActions().updateMany({ _id: { $in: ids } }, { $set: { messageId: job.telegramId } });
      if (page + 1 < pages.length) {
        await digestJobs().updateOne(filter, { $set: { state: 'ready' }, $inc: { page: 1 }, $unset: { telegramId: '' } });
      } else {
        if (!job.ids) throw new Error(`WhatsApp digest ${day} has no message ids to mark as digested`);
        await markBatchDigested(job.ids);
        await digestJobs().updateOne(filter, { $set: { state: 'idle' }, $inc: { sentParts: pages.length }, $unset: { ids: '', pages: '', page: '', telegramId: '' } });
      }
    } else if (job.state === 'ready') {
      if (!(await deliver(bot, job))) return;
    } else {
      if (job.state === 'building' && Date.now() - getChangedAt(job).getTime() < BUILD_LEASE_MS) return;
      if (!(await build(job, until))) return;
    }
    job = await digestJobs().findOne({ _id: day });
  }
}

export async function sendPendingWhatsAppDigests(bot: Bot): Promise<void> {
  if (!Number.isSafeInteger(MY_USER_ID) || MY_USER_ID <= 0) throw new Error('Private WhatsApp digest requires a valid owner Telegram user ID');
  const now = new Date();
  // The midnight run closes the day that just ended and leaves the new one for the morning.
  const lastDay = digestDay(subHours(now, 1));
  for (let age = RETENTION_DAYS; age >= 0; age--) {
    const day = shiftDay(lastDay, -age);
    try {
      await runDay(bot, day, now);
    } catch {
      // Model/Telegram errors can contain the transcript or the bot token.
      logger.error(`WhatsApp digest ${day} did not finish; retained state will be checked again on the next run.`);
    }
  }
  await eraseDigestedBefore(digestDay(now));
}
