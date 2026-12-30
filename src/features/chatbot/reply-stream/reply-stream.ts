import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import type { NewTokenIndices } from '@langchain/core/callbacks/base';
import type { MessageStreamer } from '@services/telegram';
import { replaceRemoteMedia } from '../utils';

// Shorter text isn't shown yet. A bare ✅ is often replaced by a receipt, so it must never flash on screen.
const MIN_VISIBLE_CHARS = 20;

// One instance per agent turn: shows the reply as a live draft while the model writes it.
// The caller still sends the final reply itself, after stop().
export class ReplyStream extends BaseCallbackHandler {
  name = 'ReplyStream';
  // Makes LangChain stream every model call that this handler is attached to.
  readonly lc_prefer_streaming = true;
  private runId?: string;
  private text = '';
  private visible = false;
  private stopped = false;

  constructor(
    private readonly streamer: Pick<MessageStreamer, 'update' | 'cancelPending' | 'stop'>,
    private readonly onVisible: () => void,
  ) {
    super();
  }

  handleLLMNewToken(token: string, _idx: NewTokenIndices, runId: string): void {
    if (this.stopped || !token) return;
    if (runId !== this.runId) {
      this.reset();
      this.runId = runId;
    }
    this.text += token;
    if (this.text.trim().length < MIN_VISIBLE_CHARS) return;
    if (!this.visible) {
      this.visible = true;
      this.onVisible();
    }
    // Drafts load remote media too, so they need the same protection as the final reply.
    this.streamer.update(replaceRemoteMedia(this.text));
  }

  // Text written before a tool call is not the final reply.
  handleToolStart(): void {
    this.reset();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    await this.streamer.stop();
  }

  private reset(): void {
    this.text = '';
    this.visible = false;
    this.streamer.cancelPending();
  }
}
