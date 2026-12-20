// Keeps messages added from outside (schedulers, background jobs) from overlapping an agent turn of
// the same thread: both save the thread's state, and the last one to save would drop the other's messages.
// Never append from inside a turn, since the append would wait for that same turn.
export class ThreadGate {
  private readonly turns = new Map<string, Set<Promise<unknown>>>();
  private readonly appends = new Map<string, Promise<unknown>>();

  async runTurn<T>(threadId: string, turn: () => Promise<T>): Promise<T> {
    while (this.appends.has(threadId)) await Promise.allSettled([this.appends.get(threadId)]);
    const running = this.turns.get(threadId) ?? new Set();
    this.turns.set(threadId, running);
    const execution = turn();
    running.add(execution);
    try {
      return await execution;
    } finally {
      running.delete(execution);
      if (!running.size && this.turns.get(threadId) === running) this.turns.delete(threadId);
    }
  }

  // Runs after the turns and appends that are already in progress. New turns wait for it.
  async runAppend<T>(threadId: string, append: () => Promise<T>): Promise<T> {
    const inProgress = [...(this.turns.get(threadId) ?? []), this.appends.get(threadId)];
    const execution = (async () => {
      await Promise.allSettled(inProgress);
      return append();
    })();
    this.appends.set(threadId, execution);
    try {
      return await execution;
    } finally {
      if (this.appends.get(threadId) === execution) this.appends.delete(threadId);
    }
  }
}
