import { AIMessage, BaseMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import { escapeRegExp } from '@core/utils';

// Marks AIMessages written by our schedulers rather than by the model (see recordProactiveMessage).
export const PROACTIVE_MESSAGE_KWARGS = { proactive: true } as const;
// The same, for messages based on third-party content.
export const UNTRUSTED_PROACTIVE_MESSAGE_KWARGS = { ...PROACTIVE_MESSAGE_KWARGS, untrusted: true } as const;

function containsUrl(text: string, url: URL, rawUrl: string): boolean {
  const strip = (value: string) =>
    value
      .replace(/#.*$/s, '')
      .replace(/^https?:\/\/(www\.)?/i, '')
      .replace(/\/$/, '');
  const spellings = [rawUrl, url.href];
  try {
    spellings.push(decodeURI(url.href));
  } catch {
    // Not valid percent-encoding, so there is no decoded spelling to look for
  }
  // The whole address has to match: not a longer one, and not a subdomain of a known host.
  return spellings.map(strip).some((value) => new RegExp(`(?<![\\w.@-])(?:www\\.)?${escapeRegExp(value)}/?(?![\\w/?&=%+~@:-]|[.,;][\\w/])`).test(text));
}

// Whether the address was given to the model, by the user, a scheduled message or a tool result,
// as opposed to put together by the model. A composed address can carry private data to its host.
export function isKnownUrl(rawUrl: string, messages: readonly BaseMessage[]): boolean {
  if (!URL.canParse(rawUrl)) {
    return false;
  }
  const url = new URL(rawUrl);
  const argsByCallId = new Map(messages.flatMap((message) => (AIMessage.isInstance(message) ? (message.tool_calls ?? []) : [])).map((call) => [call.id, JSON.stringify(call.args)]));

  return messages.some((message) => {
    if (AIMessage.isInstance(message)) {
      return message.additional_kwargs.proactive === true && containsUrl(message.text, url, rawUrl);
    }
    if (ToolMessage.isInstance(message)) {
      // Many tools echo their input, so a result doesn't vouch for an address the model passed in.
      return containsUrl(message.text, url, rawUrl) && !containsUrl(argsByCallId.get(message.tool_call_id) ?? '', url, rawUrl);
    }
    return HumanMessage.isInstance(message) && containsUrl(message.text, url, rawUrl);
  });
}
