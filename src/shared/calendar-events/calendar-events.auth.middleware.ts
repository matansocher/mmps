import { createSecretAuthMiddleware } from '@core/express';

export const calendarEventsAuthMiddleware = createSecretAuthMiddleware({ secretEnvName: 'CALENDAR_SYNC_SECRET', notConfiguredError: 'calendar_sync_not_configured' });
