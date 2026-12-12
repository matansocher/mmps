import type { WhatsAppContact, WhatsAppRecipient } from './types';

const PHONE_SUFFIX = '@s.whatsapp.net';
const GROUP_SUFFIX = '@g.us';
const MAX_NAME_LENGTH = 60;

// People choose their own WhatsApp names, so keep them short and on a single line.
function cleanName(name: string | undefined): string {
  return (name ?? '')
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH);
}

// Accepts international numbers and local Israeli ones (05x...).
export function phoneToChatId(phone: string): string | null {
  const compact = phone.replace(/[\s().-]/g, '');
  const digits = compact.replace(/^(\+|00)/, '').replace(/^0(?=\d{8,9}$)/, '972');
  return /^[1-9]\d{7,14}$/.test(digits) ? `${digits}${PHONE_SUFFIX}` : null;
}

export function toRecipient({ _id, savedName, pushName }: Pick<WhatsAppContact, '_id' | 'savedName' | 'pushName'>): WhatsAppRecipient {
  const phone = _id.endsWith(PHONE_SUFFIX) ? `+${_id.slice(0, -PHONE_SUFFIX.length)}` : undefined;
  return {
    chatId: _id,
    name: cleanName(savedName) || cleanName(pushName) || phone || 'Unknown',
    kind: _id.endsWith(GROUP_SUFFIX) ? 'group' : 'person',
    ...(phone && { phone }),
  };
}
