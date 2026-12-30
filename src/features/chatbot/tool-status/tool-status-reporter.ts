import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import type { Serialized } from '@langchain/core/load/serializable';
import type { Api } from 'grammy';
import { getErrorMessage, Logger } from '@core/utils';
import { getToolStatus, pickRunningLabel, WRITING_STATUS_LABEL } from './tool-status-labels';
import { describeToolOutcome } from './tool-status-preview';

// Telegram allows roughly one message edit per second per chat; stay comfortably below it.
export const TOOL_STATUS_MIN_UPDATE_INTERVAL_MS = 1500;

export type ToolStatusApi = Pick<Api, 'sendMessage' | 'editMessageText' | 'deleteMessage' | 'sendChatAction'>;

// One line of the checklist. Repeated calls to the same tool share a line.
type Step = {
  readonly title: string;
  readonly runningLabel: string;
  readonly activeRuns: Set<string>;
  failed: boolean;
  preview?: string;
};

// One instance per agent turn: shows a single checklist message that tracks the tools and is removed on dispose().
export class ToolStatusReporter extends BaseCallbackHandler {
  name = 'ToolStatusReporter';
  private readonly logger = new Logger('chatbot:tool-status');
  private readonly steps = new Map<string, Step>(); // by tool name, in the order they first started
  private disposed = false;
  private messageId?: number;
  private lastText?: string;
  private lastSentAt = 0;
  private flushTimer?: ReturnType<typeof setTimeout>;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly api: ToolStatusApi,
    private readonly chatId: number,
  ) {
    super();
  }

  handleToolStart(tool: Serialized, _input: string, runId: string, _parentRunId?: string, _tags?: string[], _metadata?: Record<string, unknown>, runName?: string): void {
    const toolName = runName ?? this.getToolName(tool);
    const status = getToolStatus(toolName);
    if (!status || this.disposed) return;
    const step = this.steps.get(toolName) ?? { title: status.title, runningLabel: pickRunningLabel(status), activeRuns: new Set<string>(), failed: false };
    step.activeRuns.add(runId);
    this.steps.set(toolName, step);
    this.scheduleFlush();
  }

  handleToolEnd(output: unknown, runId: string): void {
    this.finishRun(runId, (toolName) => describeToolOutcome(toolName, output));
  }

  handleToolError(_error: unknown, runId: string): void {
    this.finishRun(runId, () => ({ failed: true }));
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.hide();
    await this.queue;
  }

  // Removes the checklist, e.g. once the reply is on screen. A tool that starts later brings it back.
  hide(): void {
    clearTimeout(this.flushTimer);
    this.flushTimer = undefined;
    this.queue = this.queue.then(() => this.removeMessage());
  }

  render(): string | undefined {
    if (this.steps.size === 0) return undefined;
    const steps = [...this.steps.values()];
    const lines = steps.map((step) => this.renderStep(step));
    const isWriting = steps.every(({ activeRuns }) => activeRuns.size === 0);
    return [...lines, ...(isWriting ? [`${WRITING_STATUS_LABEL}…`] : [])].join('\n');
  }

  private renderStep({ title, runningLabel, activeRuns, failed, preview }: Step): string {
    if (activeRuns.size > 0) return `${runningLabel}…`;
    if (failed) return `⚠️ ${title}: didn’t work`;
    return preview ? `✅ ${title}: ${preview}` : `✅ ${title}`;
  }

  // The latest result wins, so a retry that works clears an earlier failure.
  private finishRun(runId: string, getOutcome: (toolName: string) => ReturnType<typeof describeToolOutcome>): void {
    const entry = [...this.steps].find(([, { activeRuns }]) => activeRuns.has(runId));
    if (!entry || this.disposed) return;
    const [toolName, step] = entry;
    const { failed, preview } = getOutcome(toolName);
    step.activeRuns.delete(runId);
    step.failed = failed;
    step.preview = preview;
    this.scheduleFlush();
  }

  // Coalesces bursts of tool events into at most one Telegram call per interval.
  private scheduleFlush(): void {
    if (this.flushTimer || this.disposed) return;
    const delay = Math.max(0, this.lastSentAt + TOOL_STATUS_MIN_UPDATE_INTERVAL_MS - Date.now());
    this.flushTimer = setTimeout(() => {
      this.flushTimer = undefined;
      this.queue = this.queue.then(() => this.send());
    }, delay);
  }

  private async send(): Promise<void> {
    const text = this.render();
    if (this.disposed || !text || text === this.lastText) return;
    this.lastSentAt = Date.now();
    this.lastText = text;
    try {
      if (this.messageId) {
        await this.api.editMessageText(this.chatId, this.messageId, text);
        return;
      }
      const { message_id } = await this.api.sendMessage(this.chatId, text);
      this.messageId = message_id;
      // Sending a message clears the typing indicator, so restore it.
      await this.api.sendChatAction(this.chatId, 'typing').catch(() => {});
    } catch (err) {
      this.logger.warn(`Failed to update tool status for chat ${this.chatId}: ${getErrorMessage(err)}`);
    }
  }

  private async removeMessage(): Promise<void> {
    if (!this.messageId) return;
    await this.api.deleteMessage(this.chatId, this.messageId).catch(() => {});
    this.messageId = undefined;
    this.lastText = undefined;
  }

  private getToolName(tool: Serialized): string {
    if ('name' in tool && typeof tool.name === 'string') return tool.name;
    if (Array.isArray(tool.id) && tool.id.length > 0) return tool.id[tool.id.length - 1];
    return 'unknown';
  }
}
