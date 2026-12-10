import { HumanMessage, ToolMessage } from '@langchain/core/messages';
import { createMiddleware, detectCreditCard } from 'langchain';
import type { GuardrailNotify } from './guardrail-notifier';

export const CREDIT_CARD_MARKER = '[REDACTED_CREDIT_CARD]';
export const REDACTION_MARKER = '[REDACTED]';

const PEM_LABEL = ['PRIVATE', 'KEY'].join(' ');
const PEM_BLOCK = new RegExp(`-----BEGIN [A-Z ]*${PEM_LABEL}-----[\\s\\S]*?-----END [A-Z ]*${PEM_LABEL}-----`, 'g');

// Credentials that should never reach the model, e.g. from a GitHub job log or a fetched page.
// Emails, phone numbers and URLs are deliberately not redacted: Gmail, contacts and browsing need them.
const CREDENTIAL_PATTERNS: readonly { readonly kind: string; readonly pattern: RegExp }[] = [
  { kind: 'private key', pattern: PEM_BLOCK },
  { kind: 'OpenAI key', pattern: /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}/g },
  { kind: 'GitHub token', pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})\b/g },
  { kind: 'AWS key', pattern: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g },
  { kind: 'Google API key', pattern: /\bAIza[A-Za-z0-9_-]{35}\b/g },
  { kind: 'Slack token', pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g },
  { kind: 'Telegram bot token', pattern: /\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b/g },
  { kind: 'bearer token', pattern: /\bBearer\s+[A-Za-z0-9._~+/-]{20,}=*/g },
];

export function redactCreditCards(text: string): { readonly text: string; readonly count: number } {
  const matches = detectCreditCard(text);
  let result = text;
  for (const match of [...matches].sort((a, b) => b.start - a.start)) {
    result = result.slice(0, match.start) + CREDIT_CARD_MARKER + result.slice(match.end);
  }
  return { text: result, count: matches.length };
}

export function redactCredentials(text: string): { readonly text: string; readonly kinds: readonly string[] } {
  const kinds: string[] = [];
  let result = text;
  for (const { kind, pattern } of CREDENTIAL_PATTERNS) {
    const replaced = result.replace(pattern, REDACTION_MARKER);
    if (replaced !== result) {
      kinds.push(kind);
      result = replaced;
    }
  }
  return { text: result, kinds };
}

// Redacts string content and the text blocks of multimodal content; image blocks are left as-is.
function redactContent(content: HumanMessage['content']): { readonly content: HumanMessage['content']; readonly count: number } {
  if (typeof content === 'string') {
    const { text, count } = redactCreditCards(content);
    return { content: text, count };
  }
  let total = 0;
  const blocks = content.map((block) => {
    if (block.type !== 'text' || typeof block.text !== 'string') {
      return block;
    }
    const { text, count } = redactCreditCards(block.text);
    total += count;
    return count ? { ...block, text } : block;
  });
  return { content: total ? (blocks as HumanMessage['content']) : content, count: total };
}

// Credit card numbers in the user's latest message are redacted before the model sees them. The
// message keeps its id, so the redacted version replaces the original in the checkpointed history.
// Credentials in tool results are redacted before they are added to the conversation.
export function createPiiGuardMiddleware({ notify }: { readonly notify?: GuardrailNotify } = {}) {
  return createMiddleware({
    name: 'PiiGuardMiddleware',
    beforeModel: async (state) => {
      const messages = state.messages;
      let index = messages.length - 1;
      while (index >= 0 && !HumanMessage.isInstance(messages[index])) {
        index--;
      }
      if (index === -1) {
        return undefined;
      }
      const message = messages[index] as HumanMessage;
      const { content, count } = redactContent(message.content);
      if (!count) {
        return undefined;
      }
      notify?.({ kind: 'credit_card_input' });
      const updated = new HumanMessage({ content, id: message.id, name: message.name, additional_kwargs: message.additional_kwargs, response_metadata: message.response_metadata });
      // The messages reducer replaces by id; the state typings don't expose `messages` as writable here
      return { messages: [...messages.slice(0, index), updated, ...messages.slice(index + 1)] } as never;
    },
    wrapToolCall: async (request, handler) => {
      const result = await handler(request);
      if (!ToolMessage.isInstance(result) || typeof result.content !== 'string') {
        return result;
      }
      const { text, kinds } = redactCredentials(result.content);
      if (!kinds.length) {
        return result;
      }
      notify?.({ kind: 'credential_in_tool_result', tool: request.toolCall.name, credentialKinds: kinds });
      return new ToolMessage({ content: text, tool_call_id: result.tool_call_id, name: result.name, status: result.status, artifact: result.artifact, id: result.id });
    },
  });
}
