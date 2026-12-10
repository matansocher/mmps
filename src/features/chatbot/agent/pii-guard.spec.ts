import { AIMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import { MemorySaver } from '@langchain/langgraph';
import { createAgent, fakeModel, type ReactAgent, tool } from 'langchain';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createPiiGuardMiddleware, CREDIT_CARD_MARKER, redactCredentials, REDACTION_MARKER } from './pii-guard';

const CARD = '4111 1111 1111 1111';
const GITHUB_TOKEN = `ghp_${'a'.repeat(36)}`;

function echoTool(output: string) {
  return tool(async () => output, { name: 'get_job_log', description: 'job log', schema: z.object({}) });
}

async function run(input: HumanMessage, { toolOutput }: { readonly toolOutput?: string } = {}) {
  const notify = vi.fn();
  const tools = toolOutput === undefined ? [] : [echoTool(toolOutput)];
  const model =
    toolOutput === undefined
      ? fakeModel().respond(new AIMessage('done'))
      : fakeModel()
          .respondWithTools([{ name: 'get_job_log', args: {} }])
          .respond(new AIMessage('done'));
  const agent: ReactAgent = createAgent({ model, tools, checkpointer: new MemorySaver(), middleware: [createPiiGuardMiddleware({ notify })] });
  const result = await agent.invoke({ messages: [input] }, { configurable: { thread_id: `t-${Math.random()}` } });
  return { messages: result.messages, notify };
}

describe('createPiiGuardMiddleware()', () => {
  it('should redact a credit card number from the user message and notify', async () => {
    const { messages, notify } = await run(new HumanMessage(`pay with ${CARD} please`));

    expect(messages[0].content).toEqual(`pay with ${CREDIT_CARD_MARKER} please`);
    expect(notify).toHaveBeenCalledWith({ kind: 'credit_card_input' });
  });

  it('should redact text blocks and keep image blocks of a multimodal message', async () => {
    const image = { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } };

    const { messages } = await run(new HumanMessage({ content: [{ type: 'text', text: `card ${CARD}` }, image] }));

    expect(messages[0].content).toEqual([{ type: 'text', text: `card ${CREDIT_CARD_MARKER}` }, image]);
  });

  it('should leave a message without card numbers untouched', async () => {
    const { messages, notify } = await run(new HumanMessage('call me at 054-1234567, order 1234 5678'));

    expect(messages[0].content).toEqual('call me at 054-1234567, order 1234 5678');
    expect(notify).not.toHaveBeenCalled();
  });

  it('should redact credentials from tool results and notify', async () => {
    const { messages, notify } = await run(new HumanMessage('why did the job fail?'), { toolOutput: `auth with ${GITHUB_TOKEN} failed` });

    const toolMessage = messages.find((message) => ToolMessage.isInstance(message));
    expect(toolMessage?.content).toEqual(`auth with ${REDACTION_MARKER} failed`);
    expect(notify).toHaveBeenCalledWith({ kind: 'credential_in_tool_result', tool: 'get_job_log', credentialKinds: ['GitHub token'] });
  });
});

describe('redactCredentials()', () => {
  test.each([
    { kind: 'OpenAI key', text: `sk-proj-${'x'.repeat(30)}` },
    { kind: 'GitHub token', text: GITHUB_TOKEN },
    { kind: 'AWS key', text: `AKIA${'A'.repeat(16)}` },
    { kind: 'Google API key', text: `AIza${'b'.repeat(35)}` },
    { kind: 'Telegram bot token', text: `123456789:AA${'c'.repeat(33)}` },
    { kind: 'bearer token', text: `Bearer ${'d'.repeat(30)}` },
  ])('should redact a $kind', ({ kind, text }) => {
    expect(redactCredentials(`value: ${text} end`)).toEqual({ text: `value: ${REDACTION_MARKER} end`, kinds: [kind] });
  });

  it('should leave emails and URLs untouched', () => {
    const text = 'from dana@example.com, see https://example.com/a?b=c';
    expect(redactCredentials(text)).toEqual({ text, kinds: [] });
  });
});
