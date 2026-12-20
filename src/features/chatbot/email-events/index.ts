export { DB_NAME, EMAIL_EVENTS_COLLECTION } from './constants';
export type { EmailEvent, EmailEventDetails, EmailEventStatus } from './types';
export { claimEmailEvent, ensureEmailEventIndexes, getEmailEventById, getScannedEmailIds, markEmailsScanned, resolveEmailEvent } from './email-event.repository';
export { buildCalendarEvent, formatEventWhen } from './email-event.utils';
