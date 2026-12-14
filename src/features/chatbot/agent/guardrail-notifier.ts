import { getErrorMessage, Logger } from '@core/utils';

const logger = new Logger('chatbot:guardrails');

const DEDUPE_WINDOW_MS = 60_000;

export type GuardrailEvent =
  | { readonly kind: 'credit_card_input' }
  | { readonly kind: 'credential_in_tool_result'; readonly tool: string; readonly credentialKinds: readonly string[] }
  | { readonly kind: 'action_blocked'; readonly tool: string; readonly action?: string; readonly sources: readonly string[] }
  // Carries no address: Telegram would open it to build a link preview.
  | { readonly kind: 'url_blocked' };

export type GuardrailNotify = (event: GuardrailEvent) => void;

export function formatGuardrailEvent(event: GuardrailEvent): string {
  switch (event.kind) {
    case 'credit_card_input':
      return '🛡️ Guardrail: a credit card number in your message was redacted before it reached the AI model or chat history.';
    case 'credential_in_tool_result':
      return `🛡️ Guardrail: redacted ${event.credentialKinds.join(', ')} from the ${event.tool} tool result before the AI model saw it.`;
    case 'action_blocked': {
      const target = event.action ? `${event.tool}.${event.action}` : event.tool;
      return `🛡️ Guardrail: blocked ${target} because untrusted content (${event.sources.join(', ')}) was read in the same turn. If you meant it, confirm explicitly in your next message.`;
    }
    case 'url_blocked':
      return '🛡️ Guardrail: blocked opening a web address that neither you nor a tool provided. If you want that page opened, paste its link.';
  }
}

function dedupeKey(event: GuardrailEvent): string {
  switch (event.kind) {
    case 'credit_card_input':
    case 'url_blocked':
      return event.kind;
    case 'credential_in_tool_result':
      return `${event.kind}:${event.tool}`;
    case 'action_blocked':
      return `${event.kind}:${event.tool}:${event.action ?? ''}`;
  }
}

// Fire-and-forget: a failing Telegram send is logged and never breaks the agent turn. The same
// event is sent at most once per window, so a model retrying a blocked call doesn't spam.
export function createGuardrailNotifier(send: (text: string) => Promise<unknown>, { dedupeWindowMs = DEDUPE_WINDOW_MS }: { readonly dedupeWindowMs?: number } = {}): GuardrailNotify {
  const lastSentAt = new Map<string, number>();
  return (event) => {
    logger.warn(`Guardrail triggered: ${JSON.stringify(event)}`);
    const key = dedupeKey(event);
    const now = Date.now();
    if (now - (lastSentAt.get(key) ?? -Infinity) < dedupeWindowMs) {
      return;
    }
    lastSentAt.set(key, now);
    try {
      Promise.resolve(send(formatGuardrailEvent(event))).catch((err) => logger.error(`Failed to send guardrail notification: ${getErrorMessage(err)}`));
    } catch (err) {
      logger.error(`Failed to send guardrail notification: ${getErrorMessage(err)}`);
    }
  };
}
