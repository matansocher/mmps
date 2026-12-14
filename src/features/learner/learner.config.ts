import type { TelegramBotConfig } from '@services/telegram';

export const BOT_CONFIG = {
  id: 'LEARNER',
  name: 'Learner Bot 📚',
  token: 'LEARNER_TELEGRAM_BOT_TOKEN',
  commands: {
    START: { command: '/start', description: 'Start learning', hide: true },
    TODAY: { command: '/today', description: "📚 Today's bite" },
    APP: { command: '/app', description: '🚀 Open the app' },
  },
} satisfies TelegramBotConfig;

export const ANALYTIC_EVENT_NAMES = {
  START: 'START',
  TODAY: 'TODAY',
  APP: 'APP',
  RATED: 'RATED',
} as const;

export enum BOT_ACTIONS {
  GOT_IT = 'got_it',
  FUZZY = 'fuzzy',
  NOPE = 'nope',
  START = 'start',
}

export const INLINE_KEYBOARD_SEPARATOR = '|';
