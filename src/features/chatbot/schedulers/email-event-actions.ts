// Buttons of single-event suggestions sent before the email digest replaced them.
export const EMAIL_EVENT_ACTION_PREFIX = 'emailevent';

export type EmailEventAction = 'add' | 'dismiss';

export type ParsedEmailEventCallback = {
  readonly action: EmailEventAction;
  readonly emailEventId: string;
};

export function parseEmailEventCallbackData(data: string): ParsedEmailEventCallback | null {
  const [prefix, action, emailEventId] = data.split(':');
  if (prefix !== EMAIL_EVENT_ACTION_PREFIX || !emailEventId || (action !== 'add' && action !== 'dismiss')) {
    return null;
  }
  return { action, emailEventId };
}
