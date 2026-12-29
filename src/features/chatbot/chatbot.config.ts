import { API_CONSTANTS } from 'grammy';
import { env } from 'node:process';
import type { TelegramBotConfig } from '@services/telegram';

export const BOT_CONFIG: TelegramBotConfig = {
  id: 'CHATBOT',
  name: 'Chatbot 🤖',
  token: 'CHATBOT_TELEGRAM_BOT_TOKEN',
  // Reactions are off by default.
  allowedUpdates: [...API_CONSTANTS.DEFAULT_UPDATE_TYPES, 'message_reaction'],
  commands: {
    START: { command: '/start', description: 'התחלה מחדש', hide: true },
    MEMORY: { command: '/memory', description: 'צפייה ועריכה של מה שאני זוכר עליך' },
  },
};

const SUMMARY_KEEP_TOKENS = parseInt(env.CHATBOT_SUMMARY_KEEP_TOKENS || '8000', 10);

// City for the nightly summary's weather and the rain alert. Read on use, not at import: .env is loaded after this module is evaluated.
export function getSummaryLocation(): string {
  const location = env.CHATBOT_SUMMARY_LOCATION?.trim();
  if (!location) throw new Error('CHATBOT_SUMMARY_LOCATION is not configured');
  return location;
}

export const CHATBOT_CONFIG = {
  // Toggle per-turn token/cost observability. Defaults on; set CHATBOT_USAGE_TRACKING=false to disable.
  usageTracking: env.CHATBOT_USAGE_TRACKING !== 'false',
  // Scheduled messages are appended to the chat's agent thread so follow-up replies have context.
  // Long digests are cut to this many characters; summarization compresses the thread over time.
  proactiveMemory: {
    maxChars: 6000,
  },
  summarization: {
    // Summarize once the retained history grows past this many tokens. Token-based bounding is
    // the primary guard: message counts don't bound context or checkpoint size, since a single
    // retained turn can carry a base64 image or a full transcript. See CHATBOT_SUMMARY_PROMPT.
    triggerTokens: parseInt(env.CHATBOT_SUMMARY_TRIGGER_TOKENS || '24000', 10),
    // Secondary message-count trigger (OR with the token trigger) so very chatty short threads
    // still get compressed even when they stay under the token budget.
    triggerMessages: parseInt(env.CHATBOT_SUMMARY_TRIGGER_MESSAGES || '40', 10),
    // The message-count trigger also requires this many tokens. Otherwise a retained tail of
    // ~keepTokens made of short messages stays at the message count and re-summarizes every turn.
    messageTriggerMinTokens: SUMMARY_KEEP_TOKENS * 2,
    // Keep roughly this many tokens of the most recent turns verbatim after summarizing the rest.
    keepTokens: SUMMARY_KEEP_TOKENS,
  },
  // Bounded execution budget for a single turn. A request timeout only covers one model call,
  // and recursionLimit only bounds graph steps — these are the real per-turn ceilings.
  execution: {
    // Max model requests allowed in a single agent run (turn). "end" lets the agent finish gracefully.
    modelCallLimitPerRun: parseInt(env.CHATBOT_MODEL_CALL_LIMIT || '8', 10),
    // Max tool calls allowed in a single agent run. "continue" blocks further tool calls with an
    // error message but lets the model wrap up its answer.
    toolCallLimitPerRun: parseInt(env.CHATBOT_TOOL_CALL_LIMIT || '12', 10),
    // Wall-clock deadline for the whole turn (ms). Aborts the run regardless of where it is.
    turnTimeoutMs: parseInt(env.CHATBOT_TURN_TIMEOUT_MS || '180000', 10),
  },
  // Attaches up to `maxVideosPerChat` of the newest collected TikTok videos to the daily social
  // media digest as playable Telegram videos. All bounds are enforced against the actual stream,
  // not the (missing/lying) Content-Length. Disabled by default; set CHATBOT_VIDEO_DIGEST=true to enable.
  videoDigest: {
    enabled: env.CHATBOT_VIDEO_DIGEST === 'true',
    maxVideosPerChat: parseInt(env.CHATBOT_VIDEO_DIGEST_MAX_VIDEOS || '5', 10),
    maxBytes: parseInt(env.CHATBOT_VIDEO_DIGEST_MAX_BYTES || '49000000', 10),
    // Per-attempt wall-clock budget for resolving + streaming a single video.
    downloadTimeoutMs: parseInt(env.CHATBOT_VIDEO_DIGEST_TIMEOUT_MS || '60000', 10),
    // Overall wall-clock budget for one video across ALL its retries (download + send + any 429
    // wait), so worst-case time per video can't grow to maxAttempts * (timeout + 429 sleep). Once
    // exhausted the video falls back to link-only. Bounds each attempt's download timeout too.
    totalBudgetMs: parseInt(env.CHATBOT_VIDEO_DIGEST_TOTAL_BUDGET_MS || '120000', 10),
    // Redirect hops validated against the SSRF guard before the byte stream is accepted.
    maxRedirects: parseInt(env.CHATBOT_VIDEO_DIGEST_MAX_REDIRECTS || '5', 10),
    // Bounded short retries per video (download + send). No next-day retry.
    maxAttempts: parseInt(env.CHATBOT_VIDEO_DIGEST_MAX_ATTEMPTS || '2', 10),
  },
  // Sends photos of up to `maxPostsPerChat` of the newest collected tweets that have images as
  // Telegram albums after the text digest. Set CHATBOT_IMAGE_DIGEST=false to disable.
  imageDigest: {
    enabled: env.CHATBOT_IMAGE_DIGEST !== 'false',
    maxPostsPerChat: parseInt(env.CHATBOT_IMAGE_DIGEST_MAX_POSTS || '5', 10),
  },
  // Long-term memory facts appended to the system prompt on every model call (newest first).
  memory: {
    maxInjectedFacts: parseInt(env.CHATBOT_MEMORY_MAX_FACTS || '100', 10),
    // ~2k tokens; older facts beyond this are dropped from the prompt (still reachable via recall).
    maxInjectedChars: parseInt(env.CHATBOT_MEMORY_MAX_CHARS || '8000', 10),
  },
  // Both email jobs look back a few days, so downtime or a busy day doesn't drop emails. Processed ones are skipped.
  emailScan: {
    lookbackDays: 3,
    listLimit: 200,
  },
  emailCleanup: {
    threshold: 0.75,
    maxEmails: 50,
    batchSize: 20,
  },
  emailDigest: {
    maxEmails: 30,
    batchSize: 10,
    maxBodyChars: 2000,
  },
};

// OR'd conditions; each object's properties are AND'd.
export const CHATBOT_SUMMARIZATION_TRIGGER = [
  { tokens: CHATBOT_CONFIG.summarization.triggerTokens },
  { messages: CHATBOT_CONFIG.summarization.triggerMessages, tokens: CHATBOT_CONFIG.summarization.messageTriggerMinTokens },
];

// {messages} is required — the middleware substitutes the messages being summarized there.
export const CHATBOT_SUMMARY_PROMPT = `You are compressing the older part of a personal-assistant conversation so it can replace the original messages while staying within the token budget.

Preserve, above all:
- Durable facts about the user (name, location, family, work, health, diet, schedule).
- Stated preferences, likes/dislikes, and how the user wants the assistant to behave.
- Open tasks, reminders, promises, and anything the assistant still needs to follow up on.
- Decisions already made and actions already taken (so they are not repeated).

Rules:
- Keep it concise but lossless on the points above; drop small talk and resolved chit-chat.
- Preserve the language a fact was expressed in (do not translate Hebrew to English or vice versa).
- Write neutral notes, not a reply to the user.
- Respond ONLY with the extracted context, no preamble or closing text.

<messages>
{messages}
</messages>`;
