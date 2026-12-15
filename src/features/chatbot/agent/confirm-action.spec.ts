import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { MemorySaver } from '@langchain/langgraph';
import { createAgent, fakeModel, tool } from 'langchain';
import { describe, expect, it, test } from 'vitest';
import { z } from 'zod';
import { createConfirmActionMiddleware, getMissingApproval } from './confirm-action';

const SEND = { name: 'gmail', args: { action: 'send', recipient: 'dana@example.com' } };

function setup(model: ReturnType<typeof fakeModel>) {
  const calls: unknown[] = [];
  const gmail = tool(
    async (args) => {
      calls.push(args);
      return 'ok';
    },
    { name: 'gmail', description: 'gmail', schema: z.object({ action: z.string(), recipient: z.string().optional() }) },
  );
  const agent = createAgent({ model, tools: [gmail], checkpointer: new MemorySaver(), middleware: [createConfirmActionMiddleware()] });
  const say = (text: string) => agent.invoke({ messages: [new HumanMessage(text)] }, { configurable: { thread_id: 't' } });
  return { calls, say };
}

describe('createConfirmActionMiddleware()', () => {
  it('should hold the first attempt and send after the user approves', async () => {
    const model = fakeModel().respondWithTools([SEND]).respond(new AIMessage('Send "Hi" to Dana@example.com?')).respondWithTools([SEND]).respond(new AIMessage('Sent'));
    const { calls, say } = setup(model);

    await say('email dana@example.com hi');
    expect(calls).toHaveLength(0);

    await say('yes');
    expect(calls).toHaveLength(1);
  });

  it('should not affect other gmail actions', async () => {
    const { calls, say } = setup(
      fakeModel()
        .respondWithTools([{ name: 'gmail', args: { action: 'list' } }])
        .respond(new AIMessage('done')),
    );

    await say('any mail?');

    expect(calls).toHaveLength(1);
  });
});

describe('getMissingApproval()', () => {
  const address = 'dana@example.com';
  const deploy = { name: 'github', args: { action: 'deploy' } };

  test.each([
    { case: 'shown in the last reply', messages: [new AIMessage(`To: ${address}`), new HumanMessage('yes')], expected: true },
    { case: 'only in the user message', messages: [new AIMessage('To whom?'), new HumanMessage(address)], expected: false },
    { case: 'only in an older reply', messages: [new AIMessage(address), new HumanMessage('no'), new AIMessage('OK'), new HumanMessage('yes')], expected: false },
    { case: 'only in a scheduled message', messages: [new AIMessage(`[Scheduled message: x, sent y]\n\n${address}`), new HumanMessage('yes')], expected: false },
    { case: 'not the one that was shown', messages: [new AIMessage('To: other@example.com'), new HumanMessage('yes')], expected: false },
  ])('should allow sending: $expected, when the recipient is $case', ({ messages, expected }) => {
    expect(getMissingApproval(SEND, messages) === undefined).toEqual(expected);
  });

  test.each([
    { messages: [new HumanMessage('deploy mmps')], expected: true },
    { messages: [new HumanMessage('תעשה דיפלוי')], expected: true },
    { messages: [new AIMessage('Deploy to production?'), new HumanMessage('yes')], expected: true },
    { messages: [new HumanMessage('push it out')], expected: false },
    { messages: [new AIMessage('Hi!'), new HumanMessage('send it')], expected: false },
  ])('should allow deploying: $expected, for $messages', ({ messages, expected }) => {
    expect(getMissingApproval(deploy, messages) === undefined).toEqual(expected);
  });

  it('should let other actions through', () => {
    expect(getMissingApproval({ name: 'github', args: { action: 'list_prs' } }, [new HumanMessage('any PRs?')])).toBeUndefined();
  });
});
