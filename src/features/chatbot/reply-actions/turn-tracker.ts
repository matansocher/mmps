import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import type { Serialized } from '@langchain/core/load/serializable';
import { isReadOnlyToolCall, isTransientToolError } from '../agent/tool-retry';

function parseArgs(input: unknown): Record<string, unknown> {
  if (typeof input === 'object' && input !== null) return input as Record<string, unknown>;
  try {
    return JSON.parse(String(input));
  } catch {
    return {};
  }
}

// One instance per agent turn: notes what a retry needs to know, even when the turn fails and returns no tool results.
export class TurnTracker extends BaseCallbackHandler {
  name = 'TurnTracker';
  private readonly toolByRunId = new Map<string, string>();
  private readonly unavailableTools = new Set<string>();
  private changed = false;

  handleToolStart(_tool: Serialized, input: unknown, runId: string, _parentRunId?: string, _tags?: string[], _metadata?: Record<string, unknown>, runName?: string): void {
    const name = runName ?? '';
    this.toolByRunId.set(runId, name);
    // Counted from the start, since a call that failed halfway may still have gone through.
    if (!isReadOnlyToolCall({ name, args: parseArgs(input) })) this.changed = true;
  }

  handleToolEnd(_output: unknown, runId: string): void {
    this.unavailableTools.delete(this.toolByRunId.get(runId) ?? '');
  }

  handleToolError(error: unknown, runId: string): void {
    if (isTransientToolError(error)) this.unavailableTools.add(this.toolByRunId.get(runId) ?? '');
  }

  // True when a tool may have sent, saved or deleted something, so running the turn again could repeat it.
  get mayHaveChanged(): boolean {
    return this.changed;
  }

  get hasUnavailableTool(): boolean {
    return this.unavailableTools.size > 0;
  }
}
