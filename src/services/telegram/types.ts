import type { Update } from 'grammy/types';

export type TelegramBotConfig = {
  readonly id: string;
  readonly name: string;
  readonly token: string;
  readonly forceLocal?: boolean;
  readonly concurrentUpdates?: boolean; // handle updates of different chats in parallel (grammY runner) instead of one at a time
  readonly allowedUpdates?: ReadonlyArray<Exclude<keyof Update, 'update_id'>>; // replaces Telegram's default update types, so list those too
  readonly commands?: {
    [key: string]: {
      command: string;
      description: string;
      hide?: boolean;
    };
  };
  readonly keyboardOptions?: string[];
};

export type UserDetails = {
  readonly chatId: number;
  readonly telegramUserId: number;
  readonly firstName: string;
  readonly lastName: string | null;
  readonly username: string | null;
};
