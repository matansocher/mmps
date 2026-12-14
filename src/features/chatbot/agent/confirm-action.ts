import { AIMessage, BaseMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import type { ToolCall } from '@langchain/core/messages/tool';
import { createMiddleware } from 'langchain';

// Start of the messages our schedulers add to the thread (see buildProactiveMessageContent).
const SCHEDULED_MESSAGE_PREFIX = '[Scheduled message:';

const DEPLOY_WORDS = /deploy|production|\bprod\b|heroku|דיפלוי|פרודקשן|פרוס|פריסה/i;

const SEND_NOT_APPROVED =
  'Not sent: the user has not approved this email yet. Show them the exact recipient address, subject and body, ask for approval, and send it only after they approve in their next message.';
const DEPLOY_NOT_REQUESTED = 'Not deployed: the user did not mention a deploy. Ask whether they mean deploying to production, and deploy only after they say yes in their next message.';

type LastExchange = {
  readonly userText: string;
  readonly previousReply: string; // what the assistant said right before it, so what the user is answering
};

function getLastExchange(messages: readonly BaseMessage[]): LastExchange {
  const newestFirst = [...messages].reverse();
  const userIndex = newestFirst.findIndex((message) => HumanMessage.isInstance(message));
  const reply = newestFirst.slice(userIndex + 1).find((message) => AIMessage.isInstance(message) && !message.text.startsWith(SCHEDULED_MESSAGE_PREFIX));
  return { userText: newestFirst[userIndex]?.text ?? '', previousReply: reply?.text ?? '' };
}

// Returns why the call has to wait for the user, or undefined when it can run.
export function getMissingApproval({ name, args }: Pick<ToolCall, 'name' | 'args'>, messages: readonly BaseMessage[]): string | undefined {
  if (name === 'gmail' && args?.action === 'send') {
    const recipient = String(args.recipient ?? '')
      .trim()
      .toLowerCase();
    const wasShown = recipient !== '' && getLastExchange(messages).previousReply.toLowerCase().includes(recipient);
    return wasShown ? undefined : SEND_NOT_APPROVED;
  }
  if (name === 'github' && args?.action === 'deploy') {
    const { userText, previousReply } = getLastExchange(messages);
    return DEPLOY_WORDS.test(userText) || DEPLOY_WORDS.test(previousReply) ? undefined : DEPLOY_NOT_REQUESTED;
  }
  return undefined;
}

// The prompt tells the model to ask before these actions, but it doesn't always. They can't be
// undone, so an attempt without the user's say is turned into a question here.
export function createConfirmActionMiddleware() {
  return createMiddleware({
    name: 'ConfirmActionMiddleware',
    wrapToolCall: async (request, handler) => {
      const { toolCall, state } = request;
      const missingApproval = getMissingApproval(toolCall, state.messages);
      if (!missingApproval) {
        return handler(request);
      }
      return new ToolMessage({ content: missingApproval, tool_call_id: toolCall.id ?? '', name: toolCall.name, status: 'error' });
    },
  });
}
