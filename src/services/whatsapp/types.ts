import type { WAMessage } from 'baileys';

export type WhatsAppDigestMessage = {
  readonly chatId: string;
  readonly contactId?: string; // the person's id in the contact list, direct chats only
  readonly chatName: string;
  readonly messageId: string;
  readonly sender: string;
  readonly fromOwner: boolean;
  readonly sentAt: Date;
  readonly text: string;
};

export type WhatsAppVoiceNote = {
  readonly message: WhatsAppDigestMessage;
  readonly original: WAMessage; // to reply to it
  readonly seconds: number;
  readonly ephemeralExpiration?: number; // set in chats with disappearing messages
  readonly download: () => Promise<Buffer>;
};

export type WhatsAppContactUpdate = {
  readonly id: string; // WhatsApp JID of a person or a group
  readonly savedName?: string;
  readonly pushName?: string;
};

type WhatsAppMessageBase = {
  readonly messaging_product: 'whatsapp';
  readonly recipient_type: 'individual';
  readonly to: string;
};

export type WhatsAppTextMessageRequest = WhatsAppMessageBase & {
  readonly type: 'text';
  readonly text: { readonly body: string };
};

export type WhatsAppStickerMessageRequest = WhatsAppMessageBase & {
  readonly type: 'sticker';
  readonly sticker: { readonly id: string };
};

export type WhatsAppReplyButton = {
  readonly id: string; // returned in the tap's button_reply, up to 256 chars
  readonly title: string; // up to 20 chars
};

export type WhatsAppButtonsMessageRequest = WhatsAppMessageBase & {
  readonly type: 'interactive';
  readonly interactive: {
    readonly type: 'button';
    readonly body: { readonly text: string };
    readonly action: { readonly buttons: ReadonlyArray<{ readonly type: 'reply'; readonly reply: WhatsAppReplyButton }> };
  };
};

export type WhatsAppTemplateMessageRequest = WhatsAppMessageBase & {
  readonly type: 'template';
  readonly template: {
    readonly name: string;
    readonly language: { readonly code: string };
    readonly components?: ReadonlyArray<
      | { readonly type: 'body'; readonly parameters: ReadonlyArray<{ readonly type: 'text'; readonly text: string }> }
      | {
          readonly type: 'button';
          readonly sub_type: 'quick_reply';
          readonly index: string;
          readonly parameters: ReadonlyArray<{ readonly type: 'payload'; readonly payload: string }>;
        }
    >;
  };
};

export type WhatsAppSendMessageResponse = {
  readonly messages?: ReadonlyArray<{ readonly id: string }>;
};

export type WhatsAppMediaInfo = {
  readonly url: string;
  readonly mime_type: string;
  readonly sha256: string;
  readonly file_size: number;
  readonly id: string;
};

export type WhatsAppReactionMessageRequest = WhatsAppMessageBase & {
  readonly type: 'reaction';
  readonly reaction: { readonly message_id: string; readonly emoji: string };
};

export type WhatsAppTypingIndicatorRequest = {
  readonly messaging_product: 'whatsapp';
  readonly status: 'read';
  readonly message_id: string;
  readonly typing_indicator: { readonly type: 'text' };
};

export type WhatsAppIncomingMessage = {
  readonly from: string;
  readonly id: string;
  readonly timestamp: string;
  readonly type: string;
  readonly text?: { readonly body: string };
  readonly sticker?: { readonly id: string; readonly mime_type?: string; readonly sha256?: string; readonly animated?: boolean };
  readonly context?: { readonly from?: string; readonly id?: string };
  readonly interactive?: { readonly type?: string; readonly button_reply?: { readonly id: string; readonly title: string } };
  readonly button?: { readonly payload?: string; readonly text?: string }; // template quick-reply tap
};

export type WhatsAppStatusError = {
  readonly code?: number;
  readonly title?: string;
  readonly message?: string;
  readonly error_data?: { readonly details?: string };
};

export type WhatsAppMessageStatus = {
  readonly id?: string;
  readonly status?: string;
  readonly recipient_id?: string;
  readonly errors?: ReadonlyArray<WhatsAppStatusError>;
};

export type WhatsAppWebhookPayload = {
  readonly object?: string;
  readonly entry?: ReadonlyArray<{
    readonly id?: string;
    readonly changes?: ReadonlyArray<{
      readonly field?: string;
      readonly value?: {
        readonly messaging_product?: string;
        readonly contacts?: ReadonlyArray<{ readonly wa_id?: string; readonly profile?: { readonly name?: string } }>;
        readonly messages?: ReadonlyArray<WhatsAppIncomingMessage>;
        readonly statuses?: ReadonlyArray<WhatsAppMessageStatus>;
      };
    }>;
  }>;
};

export type IncomingTextMessage = {
  readonly kind: 'text';
  readonly from: string;
  readonly id: string;
  readonly sentAt?: number; // epoch ms from Meta's message timestamp (1s precision)
  readonly text: string;
  readonly contextId?: string; // id of the message this one quote-replies to
};

export type IncomingStickerMessage = {
  readonly kind: 'sticker';
  readonly from: string;
  readonly id: string;
  readonly sentAt?: number; // epoch ms from Meta's message timestamp (1s precision)
  readonly mediaId: string;
  readonly animated: boolean;
};

export type IncomingButtonReplyMessage = {
  readonly kind: 'button';
  readonly from: string;
  readonly id: string;
  readonly sentAt?: number; // epoch ms from Meta's message timestamp (1s precision)
  readonly senderName?: string; // the sender's WhatsApp profile name
  readonly buttonId: string;
  readonly contextId?: string; // id of the message whose button was tapped
  readonly title: string;
};

// An outgoing message Meta accepted but later reported as undeliverable (arrives via a `failed` status webhook).
export type FailedMessageStatus = {
  readonly messageId: string;
  readonly recipient: string;
  readonly errorCodes: number[];
};

export type FailedStatusDescription = {
  readonly text: string;
  readonly errorCodes: number[];
};

export type IncomingMessage = IncomingTextMessage | IncomingStickerMessage | IncomingButtonReplyMessage;
