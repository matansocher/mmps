import type { Serialized } from '@langchain/core/load/serializable';
import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { MemorySaver } from '@langchain/langgraph';
import { createAgent, fakeModel, tool } from 'langchain';
import { z } from 'zod';
import { TurnTracker } from './turn-tracker';

const TOOL = {} as Serialized;
const TIMEOUT = Object.assign(new Error('slow'), { code: 'ETIMEDOUT' });

function start(tracker: TurnTracker, runId: string, name: string, args: object = {}): void {
  tracker.handleToolStart(TOOL, JSON.stringify(args), runId, undefined, undefined, undefined, name);
}

describe('TurnTracker', () => {
  test.each([
    { name: 'smart_reminders', args: { action: 'list' }, expected: false },
    { name: 'smart_reminders', args: { action: 'create' }, expected: true },
    { name: 'israel_rail', args: {}, expected: false },
    { name: 'some_new_tool', args: {}, expected: true },
  ])('should report mayHaveChanged=$expected after $name $args', ({ name, args, expected }) => {
    const tracker = new TurnTracker();
    start(tracker, 'r1', name, args);
    expect(tracker.mayHaveChanged).toEqual(expected);
  });

  it('should report a tool that stayed unavailable', () => {
    const tracker = new TurnTracker();
    start(tracker, 'r1', 'israel_rail');
    tracker.handleToolError(TIMEOUT, 'r1');
    expect(tracker.hasUnavailableTool).toEqual(true);

    start(tracker, 'r2', 'israel_rail');
    tracker.handleToolEnd('ok', 'r2');
    expect(tracker.hasUnavailableTool).toEqual(false);
  });

  it('should ignore errors that trying again will not fix', () => {
    const tracker = new TurnTracker();
    start(tracker, 'r1', 'israel_rail');
    tracker.handleToolError(new Error('Unknown station'), 'r1');
    expect(tracker.hasUnavailableTool).toEqual(false);
  });

  it.each([
    { action: 'list', expected: false },
    { action: 'create', expected: true },
  ])('should read the arguments of a real agent run ($action)', async ({ action, expected }) => {
    const tracker = new TurnTracker();
    const reminders = tool(async () => 'ok', { name: 'smart_reminders', description: 'x', schema: z.object({ action: z.string() }) });
    const model = fakeModel()
      .respondWithTools([{ name: 'smart_reminders', args: { action } }])
      .respond(new AIMessage('done'));
    const agent = createAgent({ model, tools: [reminders], checkpointer: new MemorySaver() });

    await agent.invoke({ messages: [new HumanMessage('hi')] }, { configurable: { thread_id: 't1' }, callbacks: [tracker] });

    expect(tracker.mayHaveChanged).toEqual(expected);
  });
});
