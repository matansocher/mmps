import type { Api } from 'grammy';
import { GrammyError } from 'grammy';
import { getErrorMessage, Logger, sleep } from '@core/utils';
import { TELEGRAM_MAX_RICH_MESSAGE_LENGTH } from '../constants';

const DEFAULT_UPDATE_INTERVAL_MS = 1000;
const DEFAULT_RETRY_AFTER_SECONDS = 10;
const STOP_WAIT_MS = 1000;

// grammY types signals with its own polyfill, which the native AbortSignal works as but doesn't match.
type GrammySignal = Parameters<Api['sendRichMessageDraft']>[4];

export type MessageStreamerApi = Pick<Api, 'sendRichMessageDraft'>;

export type MessageStreamerOptions = {
  readonly updateIntervalMs?: number;
};

// Shows a message as a live draft while it is being written. Drafts work in private chats only and vanish by
// themselves, so call stop() and then send the full message. Draft failures are never thrown.
export class MessageStreamer {
  private readonly logger = new Logger('telegram:message-streamer');
  private readonly draftId = Math.floor(Math.random() * 1_000_000) + 1;
  private readonly updateIntervalMs: number;
  private readonly abortController = new AbortController();

  private pendingMarkdown?: string;
  private nextSendAt = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private inFlight?: Promise<void>;
  private stopped = false;

  constructor(
    private readonly api: MessageStreamerApi,
    private readonly chatId: number,
    options: MessageStreamerOptions = {},
  ) {
    this.updateIntervalMs = options.updateIntervalMs ?? DEFAULT_UPDATE_INTERVAL_MS;
  }

  // Takes the whole text so far. Only the latest text is sent when updates come faster than the interval.
  update(markdown: string): void {
    if (this.stopped) return;
    this.pendingMarkdown = markdown.slice(0, TELEGRAM_MAX_RICH_MESSAGE_LENGTH);
    this.schedule();
  }

  // Drops an update that wasn't sent yet, e.g. when the text turned out not to be the final message.
  cancelPending(): void {
    this.pendingMarkdown = undefined;
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  // Lets a draft that is on its way land first, so it can't show up after the real message. A stuck one is aborted.
  async stop(): Promise<void> {
    this.stopped = true;
    this.cancelPending();
    if (!this.inFlight) return;
    await Promise.race([this.inFlight, sleep(STOP_WAIT_MS)]);
    this.abortController.abort();
  }

  private schedule(): void {
    if (this.stopped || this.timer || this.inFlight || this.pendingMarkdown === undefined) return;
    this.timer = setTimeout(
      () => {
        this.timer = undefined;
        this.inFlight = this.send();
      },
      Math.max(0, this.nextSendAt - Date.now()),
    );
  }

  private async send(): Promise<void> {
    const markdown = this.pendingMarkdown ?? '';
    this.pendingMarkdown = undefined;
    this.nextSendAt = Date.now() + this.updateIntervalMs;
    try {
      await this.api.sendRichMessageDraft(this.chatId, this.draftId, { markdown }, undefined, this.abortController.signal as GrammySignal);
    } catch (err) {
      if (err instanceof GrammyError && err.error_code === 429) {
        this.nextSendAt = Date.now() + (err.parameters.retry_after ?? DEFAULT_RETRY_AFTER_SECONDS) * 1000;
      }
      if (!this.stopped) this.logger.warn(`Failed to send a draft to chat ${this.chatId}: ${getErrorMessage(err)}`);
    } finally {
      this.inFlight = undefined;
      this.schedule();
    }
  }
}
