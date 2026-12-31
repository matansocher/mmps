import type { WhatsAppContact, WhatsAppNickname, WhatsAppRecipient } from './types';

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

// WhatsApp has no link to a group, or to a person whose number it hides.
export function getWhatsAppChatUrl({ phone }: Pick<WhatsAppRecipient, 'phone'>): string | undefined {
  return phone && `https://wa.me/${phone.slice(1)}`;
}

export function nameTokens(name: string): string[] {
  return (
    name
      .normalize('NFKC')
      .toLowerCase()
      .match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
  );
}

// The same people in any order. One shared spelling per person is enough, so Hebrew and English can be mixed.
export function isSameNickname(a: WhatsAppNickname, b: WhatsAppNickname): boolean {
  const toKeys = (nickname: WhatsAppNickname) => nickname.map((spellings) => spellings.map((spelling) => nameTokens(spelling).join(' ')).filter(Boolean));
  const [first, second] = [toKeys(a), toKeys(b)];
  const covers = (people: string[][], others: string[][]) => people.every((person) => others.some((other) => other.some((spelling) => person.includes(spelling))));
  return first.length === second.length && covers(first, second) && covers(second, first);
}

// A regex for any of the names. Phones type the apostrophe in names like ג'וק in several ways, so they all match each other.
export function toNamePattern(names: string[]): string {
  return names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['׳’‘`´]/g, "['׳’‘`´]")).join('|');
}

// Contacts with one of the names as whole words: "רן" fits "רן כהן" but not "קרן".
export function pickWholeNames(contacts: WhatsAppContact[], names: string[]): WhatsAppContact[] {
  const wanted = names.map(nameTokens).filter((tokens) => tokens.length);
  return contacts.filter(({ savedName, pushName }) => {
    const tokens = nameTokens(`${savedName ?? ''} ${pushName ?? ''}`);
    return wanted.some((name) => name.every((token) => tokens.includes(token)));
  });
}

// Whether a name is part of a person's saved name: "Moshe" for someone saved as "Moshe Levi".
export function isPartOfNickname({ _id, nicknames }: WhatsAppContact, names: string[]): boolean {
  if (_id.endsWith(GROUP_SUFFIX)) return false;
  const saved = (nicknames ?? []).flat(2).map(nameTokens);
  return names.map(nameTokens).some((tokens) => tokens.length > 0 && saved.some((spelling) => tokens.every((token) => spelling.includes(token))));
}

// Matches whole words, so "Dan" doesn't find "Daniel". An exact name beats a longer one: "Dana" over "Dana Cohen".
export function pickNameMatches(contacts: WhatsAppContact[], names: string[]): WhatsAppContact[] {
  const wanted = names.map(nameTokens).filter((tokens) => tokens.length);
  const matches = contacts.flatMap((contact) => {
    const saved = nameTokens(contact.savedName ?? '');
    const matching = wanted.filter((tokens) => tokens.every((token) => saved.includes(token)));
    return matching.length ? [{ contact, exact: matching.some((tokens) => tokens.length === saved.length) }] : [];
  });
  const exact = matches.filter((match) => match.exact);
  return (exact.length ? exact : matches).map(({ contact }) => contact);
}
