import { format } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import type { Bot } from 'grammy';
import { ObjectId } from 'mongodb';
import { DEFAULT_TIMEZONE } from '@core/config';
import { getErrorMessage, Logger } from '@core/utils';
import { sendShortenedMessage, TELEGRAM_MAX_MESSAGE_LENGTH } from '@services/telegram';
import { claimDigestDelivery, deletePendingPosts, getPendingPostBacklog, getPendingPostChatIds, getPendingPostsForChat, markDigestTextDelivered } from '@shared/social-follower';
import type { DigestImageEntry, DigestVideoEntry, PendingPost, SocialPlatform } from '@shared/social-follower';
import { CHATBOT_CONFIG } from '../chatbot.config';
import type { ChatbotService } from '../chatbot.service';
import { deliverDigestImages } from './social-media-image-delivery';
import { deliverDigestVideos } from './social-media-video-delivery';

const logger = new Logger('chatbot:scheduler:social-media-digest');

const DIGEST_TITLE = '*Daily social media digest* 🔔';
const SECTION_SEPARATOR = '\n\n';

// One user's rendered digest text plus the posts it represents, so we only
// acknowledge (delete) posts that actually made it into a delivered message.
export type DigestSection = {
  readonly text: string;
  readonly posts: PendingPost[];
};

const PLATFORM_LABELS = { tiktok: 'TikTok 🎵', twitter: 'X (Twitter) 🐦', youtube: 'YouTube 📺', telegram: 'Telegram 📣' } as const;
const DIGEST_PLATFORM_ORDER: readonly SocialPlatform[] = ['telegram', 'twitter', 'youtube', 'tiktok'];
const MAX_POST_TEXT_CHARS = 500;
const TRUNCATION_MARKER = '…';

// Sends the daily digest of everything the collectors stored since the last digest,
// then deletes exactly the posts that were sent (later arrivals roll into the next day).
// Iterates one chat at a time with a bounded query so a runaway backlog can't pull the
// whole collection into memory.
export async function socialMediaDigest(bot: Bot, chatbotService: ChatbotService): Promise<void> {
  const digestDate = digestDateFor();
  const chatIds = await getPendingPostChatIds();

  for (const chatId of chatIds) {
    const posts = await getPendingPostsForChat(chatId);
    if (!posts.length) {
      continue;
    }
    await logBacklog(chatId, posts.length);
    await processDigestForChat(bot, chatbotService, chatId, posts, digestDate);
  }
}

// Surfaces how far behind delivery has fallen: total pending count and how old the oldest
// still-pending post is. A digest run only carries a bounded slice, so this is the signal
// that a chat's backlog is growing beyond one run.
async function logBacklog(chatId: number, loadedCount: number): Promise<void> {
  try {
    const { count, oldestPostedAt } = await getPendingPostBacklog(chatId);
    const oldestAgeHours = oldestPostedAt ? Math.round((Date.now() - oldestPostedAt.getTime()) / 3_600_000) : 0;
    logger.log(`Chat ${chatId} backlog: ${count} pending (processing ${loadedCount}), oldest ${oldestAgeHours}h old`);
  } catch (err) {
    logger.error(`Failed to read backlog stats for chat ${chatId}: ${getErrorMessage(err)}`);
  }
}

// Runs one chat's digest keyed to a single `digestDate` supplied by the caller (computed once per
// run) so a long run that crosses local midnight buckets every chat under the same day.
export async function processDigestForChat(bot: Bot, chatbotService: ChatbotService, chatId: number, posts: PendingPost[], digestDate: string): Promise<void> {
  // Fix the video selection once per (chat, local date) so restarts/concurrent runs converge on
  // the same set, and snapshot each video's fields so deleting the pending posts is still safe.
  const videos = CHATBOT_CONFIG.videoDigest.enabled ? selectTikTokPendingPosts(posts, CHATBOT_CONFIG.videoDigest.maxVideosPerChat).map(toVideoEntry) : [];
  const images = CHATBOT_CONFIG.imageDigest.enabled ? selectTwitterImagePendingPosts(posts, CHATBOT_CONFIG.imageDigest.maxPostsPerChat).map(toImageEntry) : [];
  const record = await claimDigestDelivery({ chatId, digestDate, videos, images });

  let deliveredAny = !!record.textDeliveredAt;
  if (!record.textDeliveredAt) {
    const outcome = await sendTextDigest(bot, chatbotService, chatId, posts);
    deliveredAny = outcome.deliveredAny;
    if (outcome.deliveredAll) {
      await markDigestTextDelivered(chatId, digestDate);
    }
  }

  // Videos ride along only once the text digest was actually delivered (never on a total send
  // failure), and only when the feature is enabled. The record drives delivery from here.
  if (CHATBOT_CONFIG.videoDigest.enabled && deliveredAny) {
    await deliverDigestVideos(bot, chatId, digestDate);
  }
  if (CHATBOT_CONFIG.imageDigest.enabled && deliveredAny) {
    await deliverDigestImages(bot, chatId, digestDate);
  }
}

// Local (Asia/Jerusalem) calendar date used to key one chat's digest, so "today" matches how the
// 22:45 cron reads to the user regardless of the server's timezone.
export function digestDateFor(date: Date = new Date()): string {
  return format(toZonedTime(date, DEFAULT_TIMEZONE), 'yyyy-MM-dd');
}

// Picks up to `max` of the newest collected TikTok posts across all followed TikTok accounts.
// Posts arrive oldest-first, so this sorts newest-first before slicing. Posts without an `_id`
// are skipped: their entry could never be claimed/finalized (no stable id) and they can't be
// acknowledged/deleted safely anyway, so there is nothing to snapshot.
export function selectTikTokPendingPosts(posts: PendingPost[], max: number): PendingPost[] {
  if (max <= 0) {
    return [];
  }
  return posts
    .filter((post) => post.platform === 'tiktok' && !!post._id)
    .sort((a, b) => {
      const byTime = b.postedAt.getTime() - a.postedAt.getTime();
      return byTime !== 0 ? byTime : String(b._id ?? '').localeCompare(String(a._id ?? ''));
    })
    .slice(0, max);
}

// Newest-first tweets that carry photos, same `_id` rule as the TikTok selection.
export function selectTwitterImagePendingPosts(posts: PendingPost[], max: number): PendingPost[] {
  if (max <= 0) {
    return [];
  }
  return posts
    .filter((post) => post.platform === 'twitter' && !!post._id && !!post.imageUrls?.length)
    .sort((a, b) => b.postedAt.getTime() - a.postedAt.getTime())
    .slice(0, max);
}

function toImageEntry(post: PendingPost): DigestImageEntry {
  return {
    entryId: post._id!.toHexString(),
    username: post.username,
    displayName: post.displayName ?? null,
    postId: post.postId,
    url: post.url,
    text: post.text,
    imageUrls: post.imageUrls ?? [],
    state: 'pending',
  };
}

// Snapshots a pending post into a delivery-record entry so video delivery is decoupled from the
// pending post being deleted after the text digest is acknowledged. Only called with posts that
// have an `_id` (selection filters the rest out), so the entryId is always the real post id.
function toVideoEntry(post: PendingPost): DigestVideoEntry {
  return {
    entryId: post._id!.toHexString(),
    pendingPostId: post._id,
    username: post.username,
    displayName: post.displayName ?? null,
    postId: post.postId,
    url: post.url,
    text: post.text,
    state: 'pending',
  };
}

// Builds and sends the text digest exactly as before: pack sections into length-capped messages,
// send each, and delete only the posts whose message was delivered. Returns whether any/all
// chunks were delivered so the caller can gate video delivery and the idempotency flag.
async function sendTextDigest(bot: Bot, chatbotService: ChatbotService, chatId: number, posts: PendingPost[]): Promise<{ readonly deliveredAny: boolean; readonly deliveredAll: boolean }> {
  const sections = groupPostsByUser(posts).flatMap(buildListingSections);

  // Pack sections into messages that fit Telegram's length cap, then send each
  // message and only acknowledge (delete) the posts whose message was delivered.
  // This preserves undelivered posts across truncation, partial failures, and restarts.
  let deliveredAny = false;
  let deliveredAll = true;
  const deliveredTexts: string[] = [];
  for (const chunk of chunkSections(sections)) {
    const delivered = await sendDigestMessage(bot, chatId, chunk.text);
    if (!delivered) {
      logger.error(`Failed to send digest chunk to chat ${chatId}, keeping ${chunk.posts.length} posts for next digest`);
      deliveredAll = false;
      continue;
    }
    deliveredAny = true;
    deliveredTexts.push(chunk.text);
    const ids = chunk.posts.map((post) => post._id).filter(Boolean) as ObjectId[];
    if (ids.length) {
      await deletePendingPosts(ids);
    }
  }
  if (deliveredTexts.length) {
    await chatbotService.recordProactiveMessage(chatId, deliveredTexts.join(SECTION_SEPARATOR), 'social-media-digest', { untrusted: true });
  }
  return { deliveredAny, deliveredAll };
}

// Sends one digest message with a Markdown-stripped plain-text fallback.
// Returns whether the message was delivered so the caller can decide what to acknowledge.
async function sendDigestMessage(bot: Bot, chatId: number, text: string): Promise<boolean> {
  try {
    await sendShortenedMessage(bot, chatId, text, { parse_mode: 'Markdown' }).catch(() => sendShortenedMessage(bot, chatId, text.replace(/\\([*_`[])|[*_`[]/g, '$1')));
    return true;
  } catch (err) {
    logger.error(`Failed to send digest message to chat ${chatId}: ${getErrorMessage(err)}`);
    return false;
  }
}

// Packs account sections into length-capped messages, with the title on the first message.
export function chunkSections(sections: DigestSection[]): DigestSection[] {
  const chunks: DigestSection[] = [];

  for (const section of sections) {
    const current = chunks[chunks.length - 1];
    const isFirstOverall = chunks.length === 0;
    if (current) {
      const candidate = `${current.text}${SECTION_SEPARATOR}${section.text}`;
      if (candidate.length <= TELEGRAM_MAX_MESSAGE_LENGTH) {
        chunks[chunks.length - 1] = { text: candidate, posts: [...current.posts, ...section.posts] };
        continue;
      }
    }
    const prefix = isFirstOverall ? `${DIGEST_TITLE}${SECTION_SEPARATOR}` : '';
    chunks.push({ text: `${prefix}${section.text}`, posts: [...section.posts] });
  }

  return chunks;
}

function escapeDigestMarkdown(text: string): string {
  return text.replace(/[*_`[]/g, '\\$&');
}

function buildListingSections(userPosts: PendingPost[]): DigestSection[] {
  const { platform, username, displayName } = userPosts[0];
  const name = escapeDigestMarkdown(displayName ?? `@${username}`);
  const header = `*${PLATFORM_LABELS[platform]}* - ${name} (${userPosts.length} new)`;
  const maxSectionLength = TELEGRAM_MAX_MESSAGE_LENGTH - DIGEST_TITLE.length - SECTION_SEPARATOR.length;
  const sections: DigestSection[] = [];
  let section: DigestSection = { text: header, posts: [] };

  for (const post of userPosts) {
    const text = post.text?.trim() ? post.text : '(no caption)';
    const excerpt = text.length > MAX_POST_TEXT_CHARS ? `${text.slice(0, MAX_POST_TEXT_CHARS - 1).replace(/[\uD800-\uDBFF]$/, '')}${TRUNCATION_MARKER}` : text;
    const line = `\n- ${escapeDigestMarkdown(excerpt)}${post.url ? `\n  ${escapeDigestMarkdown(post.url)}` : ''}`;
    if (section.posts.length && section.text.length + line.length > maxSectionLength) {
      sections.push(section);
      section = { text: header, posts: [] };
    }
    section = { text: section.text + line, posts: [...section.posts, post] };
  }
  sections.push(section);
  return sections;
}

export function groupPostsByUser(posts: PendingPost[]): PendingPost[][] {
  const postsByUser = groupBy(posts, (post) => `${post.platform}:${post.username}`);
  return DIGEST_PLATFORM_ORDER.flatMap((platform) => [...postsByUser.values()].filter((userPosts) => userPosts[0].platform === platform));
}

function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const existing = grouped.get(key) || [];
    existing.push(item);
    grouped.set(key, existing);
  }
  return grouped;
}
