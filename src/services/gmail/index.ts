export { fetchUserEmails, trashEmail, markEmailAsRead, sendEmail, listMessageIds, fetchEmailFull, fetchFullEmails, isLatestInThread, downloadAttachment } from './api';
export type { EmailAttachment, FullEmail } from './api';
export { flattenParts, decodeBase64Url, extractBody, stripHtml } from './parts';
export type { EmailPart } from './parts';
