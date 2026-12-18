import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { createSecretAuthMiddleware } from '@core/express';
import { registry } from '@core/openapi';
import { Logger } from '@core/utils';
import type { IncomingSms } from './types';

extendZodWithOpenApi(z);

const logger = new Logger('chatbot:sms:api');

export const SMS_INCOMING_PATH = '/api/sms/incoming';

export const smsAuthMiddleware = createSecretAuthMiddleware({ secretEnvName: 'SMS_WEBHOOK_SECRET', notConfiguredError: 'sms_webhook_not_configured' });

const IncomingSmsSchema = z.object({
  sender: z.string().trim().min(1).max(200).openapi({ description: 'Sender name or number', example: 'Cheetah' }),
  body: z.string().trim().min(1).max(5000).openapi({ description: 'SMS text', example: 'Your package is waiting at the locker until Thursday.' }),
  receivedAt: z.string().datetime({ offset: true }).optional().openapi({ description: 'When the SMS arrived (ISO 8601). Defaults to now.', example: '2026-12-18T10:00:00+02:00' }),
});

const IncomingSmsResponseSchema = z.object({
  success: z.boolean(),
  error: z.string().optional(),
});

registry.registerPath({
  method: 'post',
  path: SMS_INCOMING_PATH,
  tags: ['SMS'],
  summary: 'Receive an SMS from the iPhone',
  description:
    'Queues an SMS for the chatbot to check. Spam is ignored; when there is something to do, the owner gets a reminder suggestion on Telegram. Requires a Bearer token (SMS_WEBHOOK_SECRET).',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: IncomingSmsSchema } } } },
  responses: {
    202: { description: 'SMS accepted', content: { 'application/json': { schema: IncomingSmsResponseSchema } } },
    400: { description: 'Invalid request body', content: { 'application/json': { schema: IncomingSmsResponseSchema } } },
    401: { description: 'Missing or invalid authentication', content: { 'application/json': { schema: IncomingSmsResponseSchema } } },
  },
});

// Replies before the AI check so the iPhone shortcut never waits on it.
export function registerSmsRoutes(app: Express, onSms: (sms: IncomingSms) => Promise<void>): void {
  app.post(SMS_INCOMING_PATH, smsAuthMiddleware, (req: Request, res: Response) => {
    const parsed = IncomingSmsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0]?.message ?? 'Invalid request body' });
      return;
    }

    const { sender, body, receivedAt } = parsed.data;
    res.status(202).json({ success: true });
    void onSms({ sender, body, receivedAt: receivedAt ? new Date(receivedAt) : new Date() }).catch(() => logger.error('Failed to process an incoming SMS'));
  });
}
