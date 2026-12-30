import { InputFile } from 'grammy';
import type { Bot, Context, InlineKeyboard } from 'grammy';
import type { Message, ReactionTypeEmoji } from 'grammy/types';
import { LOCAL_FILES_PATH, MY_USER_ID, WIFE_USER_ID } from '@core/config';
import { enqueueJob } from '@core/queue';
import { getErrorMessage, Logger } from '@core/utils';
import { deleteFile } from '@core/utils';
import { createEvent } from '@services/google-calendar';
import { notify } from '@services/notifier';
import { getTranscriptFromAudio } from '@services/openai/utils/get-transcript-from-audio';
import { downloadFile, getCallbackQueryData, getMessageData, MessageLoader, MessageStreamer, sendRichMessage } from '@services/telegram';
import { chatRetryJob, exerciseReminderJob } from '@shared/jobs';
import { deleteAllMemories, deleteMemory, getMemories, getMemoryById, updateMemory } from '@shared/memories';
import { getReminderById, updateReminderStatus } from '@shared/reminders';
import { addExercise } from '@shared/trainer';
import { celebrateStreakRecord, hasLoggedRecordWorkout } from './celebration';
import { BOT_CONFIG } from './chatbot.config';
import { ChatbotService } from './chatbot.service';
import { EMAIL_CLEANUP_CALLBACK_PREFIX, handleEmailCleanupCallback } from './email-cleanup';
import { EMAIL_DIGEST_CALLBACK_PREFIX, handleEmailDigestCallback } from './email-digest';
import { buildCalendarEvent, claimEmailEvent, resolveEmailEvent } from './email-events';
import { FileSummaryService, getFileSummaryRejection } from './file-summary';
import { isJustThanks, pickFriendlyReaction, THANKS_REACTION } from './friendly-reaction';
import { buildCancelEditKeyboard, buildClearConfirmKeyboard, buildMemoryView, MEMORY_CALLBACK_PREFIX, parseMemoryCallbackData } from './memory';
import { handleModelPriceCallback, MODEL_PRICE_CALLBACK_PREFIX } from './model-prices';
import { buildReactionPrompt, CONTROL_REACTIONS, type ControlReaction, getBotReplyText, REMIND_TOMORROW_REACTION, remindTomorrow, saveBotReply } from './reaction-controls';
import { buildReceipts, handleReceiptCallback, RECEIPT_CALLBACK_PREFIX, sendReceipt } from './receipts';
import {
  buildNextStepsKeyboard,
  buildRetryKeyboard,
  claimSavedPrompts,
  describeFailure,
  type FailureReason,
  getFailureReason,
  NEXT_STEP_CALLBACK_PREFIX,
  parseNextStepCallbackData,
  parseRetryCallbackData,
  RETRY_CALLBACK_PREFIX,
  RETRY_LATER_MINUTES,
  TurnTracker,
  UnreadableFileError,
} from './reply-actions';
import { ReplyStream } from './reply-stream';
import { describeSnoozeOption, parseEmailEventCallbackData, parseExerciseCallbackData, parseReminderCallbackData, resolveSnoozeUntil } from './schedulers';
import {
  ACTION_CALLBACK_PREFIX,
  buildActionsKeyboard,
  CHECK_IN_MESSAGE,
  CHECK_IN_SEND_CALLBACK,
  claimTranscriptionHint,
  getActionByShortId,
  getActionsByMessageId,
  handleTranscriptionCommand,
  isTranscriptionOff,
  OWNER_BUSINESS_CONNECTION_ID,
  type SecretaryActionService,
  type SecretaryMessageService,
  TRANSCRIPTION_HEADER,
  updateActionStatus,
} from './secretary';
import { buildToolImages } from './tool-images';
import { ToolStatusReporter } from './tool-status';
import { TRANSCRIPTION_STOP_HINT } from './transcription-command';
import type { ChatbotResponse, ProcessMessageOptions } from './types';
import { fileToDataUrl, getReplyContextText, replaceRemoteMedia, withReplyContext } from './utils';
import { queueVideoSummaries } from './video-summary';
import { handleDigestCallback, handleDigestTimeReply } from './whatsapp/digest-view';
import { DRAFT_CALLBACK_PREFIX, handleDraftCallback, handleDraftEditReply, sendDraftApprovals } from './whatsapp/draft-approval';
import { handleNudgeCallback, NUDGE_CALLBACK_PREFIX } from './whatsapp/nudge';
import { buildWrappedKeyboard, getWrappedYear } from './wrapped';

const EXERCISE_REMIND_DELAY_MS = 60 * 60 * 1000;
const EXPIRED_BUTTON_TEXT = 'הכפתור הזה כבר לא פעיל.';
// What the agent replies when a receipt already says everything.
const RECEIPT_ONLY_REPLY = '✅';
const BUTTON_ERROR_TEXT = 'משהו השתבש. אפשר לנסות שוב.';

// The message a turn answers. Turns can also start from a button or a reaction, which carry no message of their own.
type Turn = {
  readonly chatId: number;
  readonly messageId: number;
  readonly userText?: string; // the user's own words, when the turn answers a message of theirs. The friendly reaction fits these
};

const isOwner = (ctx: Context): boolean => ctx.from?.id === MY_USER_ID;

export class ChatbotController {
  private readonly logger = new Logger('chatbot:controller');
  // chatId -> memory id awaiting its replacement text from the /memory ✏️ button.
  private readonly pendingMemoryEdits = new Map<number, string>();

  constructor(
    private readonly chatbotService: ChatbotService,
    private readonly bot: Bot,
    private readonly secretaryMessageService: SecretaryMessageService,
    private readonly secretaryActionService: SecretaryActionService,
    private readonly fileSummaryService: FileSummaryService,
  ) {}

  init(): void {
    this.bot.command('start', (ctx) => this.startHandler(ctx));
    this.bot.command('memory', (ctx) => this.memoryHandler(ctx));
    this.bot.command('wrapped', (ctx) => this.wrappedHandler(ctx));
    this.bot.on('business_connection', (ctx) => this.businessConnectionHandler(ctx));
    this.bot.on('business_message', (ctx) => this.businessMessageHandler(ctx));
    this.bot.callbackQuery(CHECK_IN_SEND_CALLBACK, (ctx) => this.checkInSendHandler(ctx));
    this.bot.callbackQuery(/^wd:/, (ctx) => handleDigestCallback(ctx, this.chatbotService));
    this.bot.callbackQuery(new RegExp(`^${DRAFT_CALLBACK_PREFIX}`), handleDraftCallback);
    this.bot.callbackQuery(new RegExp(`^${NUDGE_CALLBACK_PREFIX}`), handleNudgeCallback);
    this.bot.callbackQuery(new RegExp(`^${EMAIL_CLEANUP_CALLBACK_PREFIX}`), (ctx) => handleEmailCleanupCallback(ctx, this.chatbotService));
    this.bot.callbackQuery(new RegExp(`^${EMAIL_DIGEST_CALLBACK_PREFIX}`), handleEmailDigestCallback);
    this.bot.callbackQuery(new RegExp(`^${MODEL_PRICE_CALLBACK_PREFIX}`), handleModelPriceCallback);
    this.bot.callbackQuery(new RegExp(`^${ACTION_CALLBACK_PREFIX}`), (ctx) => this.secretaryActionHandler(ctx));
    this.bot.callbackQuery(new RegExp(`^${MEMORY_CALLBACK_PREFIX}`), (ctx) => this.memoryCallbackHandler(ctx));
    this.bot.callbackQuery(new RegExp(`^${RECEIPT_CALLBACK_PREFIX}`), handleReceiptCallback);
    this.bot.callbackQuery(new RegExp(`^${NEXT_STEP_CALLBACK_PREFIX}`), (ctx) => this.nextStepHandler(ctx));
    this.bot.callbackQuery(new RegExp(`^${RETRY_CALLBACK_PREFIX}`), (ctx) => this.retryHandler(ctx));
    for (const reaction of CONTROL_REACTIONS) this.bot.reaction(reaction, (ctx) => this.reactionHandler(ctx, reaction));
    this.bot.on('message:text', (ctx) => this.messageHandler(ctx));
    this.bot.on('message:photo', (ctx) => this.photoHandler(ctx));
    this.bot.on('message:document', (ctx) => this.documentHandler(ctx));
    this.bot.on(['message:audio', 'message:voice'], (ctx) => this.audioHandler(ctx));
    this.bot.on('callback_query:data', (ctx) => this.callbackQueryHandler(ctx));
  }

  private async startHandler(ctx: Context): Promise<void> {
    if (this.denyIfNotOwner(ctx)) return;
    await ctx.reply('היי, אני הצ׳אטבוט שלך! איך אפשר לעזור היום?');
  }

  private async wrappedHandler(ctx: Context): Promise<void> {
    if (this.denyIfNotOwner(ctx)) return;
    await ctx.reply(`🎬 ${getWrappedYear()} שלך. כדאי להדליק סאונד.`, { reply_markup: buildWrappedKeyboard() });
  }

  private async memoryHandler(ctx: Context): Promise<void> {
    if (this.denyIfNotOwner(ctx)) return;
    const { chatId } = getMessageData(ctx);
    this.pendingMemoryEdits.delete(chatId);
    const { text, keyboard } = buildMemoryView(await getMemories(chatId), 0);
    await ctx.reply(text, { reply_markup: keyboard });
  }

  private async memoryCallbackHandler(ctx: Context): Promise<void> {
    if (!isOwner(ctx)) {
      await ctx.answerCallbackQuery();
      return;
    }

    const { chatId, data } = getCallbackQueryData(ctx);
    const callback = parseMemoryCallbackData(data);
    if (!callback) {
      await ctx.answerCallbackQuery().catch(() => {});
      return;
    }

    try {
      switch (callback.action) {
        case 'page':
          await this.renderMemoryView(ctx, chatId, callback.page);
          await ctx.answerCallbackQuery().catch(() => {});
          return;
        case 'delete': {
          const deleted = await deleteMemory(callback.memoryId, chatId);
          await this.renderMemoryView(ctx, chatId, callback.page);
          await ctx.answerCallbackQuery({ text: deleted ? '🗑 נמחק מהזיכרון' : 'כבר נמחק' }).catch(() => {});
          return;
        }
        case 'edit': {
          const memory = await getMemoryById(callback.memoryId, chatId);
          if (!memory) {
            await ctx.answerCallbackQuery({ text: 'הזיכרון לא נמצא.', show_alert: true }).catch(() => {});
            return;
          }
          this.pendingMemoryEdits.set(chatId, callback.memoryId);
          await ctx.answerCallbackQuery().catch(() => {});
          await ctx.reply(`✏️ מה הנוסח המתוקן של:\n\n${memory.content}`, { reply_markup: buildCancelEditKeyboard() });
          return;
        }
        case 'cancel_edit':
          this.pendingMemoryEdits.delete(chatId);
          await ctx.editMessageText('העריכה בוטלה.').catch(() => {});
          await ctx.answerCallbackQuery().catch(() => {});
          return;
        case 'clear':
          await ctx.editMessageText('⚠️ למחוק את כל מה שאני זוכר עליך? אי אפשר לבטל את זה.', { reply_markup: buildClearConfirmKeyboard() }).catch(() => {});
          await ctx.answerCallbackQuery().catch(() => {});
          return;
        case 'clear_confirm': {
          const count = await deleteAllMemories(chatId);
          this.pendingMemoryEdits.delete(chatId);
          await ctx.editMessageText(count === 1 ? '🧹 עובדה אחת נמחקה.' : `🧹 ${count} עובדות נמחקו.`).catch(() => {});
          await ctx.answerCallbackQuery({ text: 'הזיכרון נוקה' }).catch(() => {});
          return;
        }
      }
    } catch (err) {
      this.logger.error(`Error handling memory callback: ${getErrorMessage(err)}`);
      await ctx.answerCallbackQuery({ text: BUTTON_ERROR_TEXT, show_alert: true }).catch(() => {});
    }
  }

  private async renderMemoryView(ctx: Context, chatId: number, page: number): Promise<void> {
    const { text, keyboard } = buildMemoryView(await getMemories(chatId), page);
    // Telegram rejects edits that change nothing (e.g. a double tap); that's harmless.
    await ctx.editMessageText(text, { reply_markup: keyboard }).catch(() => {});
  }

  // Returns true when the text was consumed as the replacement for a pending /memory edit.
  private async handlePendingMemoryEdit(ctx: Context, chatId: number, text: string): Promise<boolean> {
    const memoryId = this.pendingMemoryEdits.get(chatId);
    if (!memoryId || !text?.trim() || text.startsWith('/')) return false;
    this.pendingMemoryEdits.delete(chatId);
    const updated = await updateMemory(memoryId, chatId, text);
    await ctx.reply(updated ? `🧠 עודכן: ${text.trim()}` : 'הזיכרון הזה כבר לא קיים.');
    return true;
  }

  // Silently ignore anyone who is not the owner and ping the notifier bot.
  private denyIfNotOwner(ctx: Context): boolean {
    if (isOwner(ctx)) return false;
    const { userDetails } = getMessageData(ctx);
    this.logger.warn(`Blocked non-owner message from userId=${ctx.from?.id ?? 'unknown'} username=${ctx.from?.username ?? '-'}`);
    notify(BOT_CONFIG, { action: 'BLOCKED_MESSAGE' }, userDetails);
    return true;
  }

  private businessConnectionHandler(ctx: Context): void {
    const connection = ctx.businessConnection;
    if (!connection) return;
    this.logger.log(`Business connection: id=${connection.id} enabled=${connection.is_enabled} userChatId=${connection.user_chat_id}`);
    notify(BOT_CONFIG, {
      action: 'business_connection',
      id: connection.id,
      enabled: connection.is_enabled,
      userChatId: connection.user_chat_id,
      plainText: connection.is_enabled ? `To use this connection, set OWNER_BUSINESS_CONNECTION_ID=${connection.id} and restart the app.` : 'This business connection is disabled.',
    });
  }

  // Log every business-chat message (both sides). Voice notes are transcribed, echoed into the
  // chat as the owner, and stored so the daily summary stays complete. In the wife's chat either
  // side can turn that off.
  private async businessMessageHandler(ctx: Context): Promise<void> {
    const message = ctx.businessMessage;
    if (!message) return;

    const chatId = message.chat.id;
    const fromOwner = ctx.from?.id === MY_USER_ID;
    const senderName = ctx.from?.first_name ?? undefined;
    const senderUsername = ctx.from?.username ?? undefined;
    const businessConnectionId = message.business_connection_id;

    const voiceFileId = message.voice?.file_id ?? message.audio?.file_id;
    const canToggleTranscription = chatId === WIFE_USER_ID;

    if (voiceFileId) {
      if (canToggleTranscription && (await isTranscriptionOff(chatId))) return;
      const transcript = await this.transcribeBusinessVoice(voiceFileId);
      if (transcript) {
        const hint = canToggleTranscription && (await claimTranscriptionHint(chatId)) ? `\n\n${TRANSCRIPTION_STOP_HINT}` : '';
        await this.bot.api.sendMessage(chatId, `${TRANSCRIPTION_HEADER}\n${transcript}${hint}`, businessConnectionId ? { business_connection_id: businessConnectionId } : undefined);
        await this.secretaryMessageService.storeMessage({ chatId, fromOwner, text: transcript, transcribed: true, senderName, senderUsername });
      }
      return;
    }

    const text = message.text ?? message.caption;
    if (!text) return;

    await this.secretaryMessageService.storeMessage({ chatId, fromOwner, text, senderName, senderUsername });
    if (canToggleTranscription && message.text) await handleTranscriptionCommand(this.bot, message, fromOwner);
  }

  private async transcribeBusinessVoice(fileId: string): Promise<string> {
    try {
      return await this.withDownloadedFile(fileId, (filePath) => getTranscriptFromAudio(filePath, 'chatbot-transcription'));
    } catch (err) {
      this.logger.error(`Failed to transcribe business voice: ${getErrorMessage(err)}`);
      return '';
    }
  }

  private async checkInSendHandler(ctx: Context): Promise<void> {
    if (!isOwner(ctx)) {
      await ctx.answerCallbackQuery();
      return;
    }

    if (!OWNER_BUSINESS_CONNECTION_ID) {
      await ctx.answerCallbackQuery({ text: 'Missing business connection id or target user id.', show_alert: true });
      return;
    }

    try {
      await this.bot.api.sendMessage(WIFE_USER_ID, CHECK_IN_MESSAGE, { business_connection_id: OWNER_BUSINESS_CONNECTION_ID });
      await ctx.editMessageText(`נשלח ✅\n\n"${CHECK_IN_MESSAGE}"`);
      await ctx.answerCallbackQuery({ text: 'נשלח ✅' });
    } catch (err) {
      this.logger.error(`Failed to send check-in message: ${getErrorMessage(err)}`);
      await ctx.answerCallbackQuery({ text: 'השליחה נכשלה.', show_alert: true });
    }
  }

  // One-tap execution of a suggested calendar/reminder action via the AI agent.
  private async secretaryActionHandler(ctx: Context): Promise<void> {
    if (!isOwner(ctx)) {
      await ctx.answerCallbackQuery();
      return;
    }

    const data = ctx.callbackQuery?.data ?? '';
    const shortId = data.slice(ACTION_CALLBACK_PREFIX.length);
    const action = await getActionByShortId(shortId);

    if (!action) {
      await ctx.answerCallbackQuery({ text: 'הפעולה לא נמצאה.', show_alert: true });
      return;
    }
    if (action.status === 'done') {
      await ctx.answerCallbackQuery({ text: 'כבר בוצע ✅' });
      return;
    }

    await ctx.answerCallbackQuery({ text: 'בטיפול… ⏳' });

    const { ok, text } = await this.secretaryActionService.execute(action.instruction);
    await updateActionStatus(shortId, ok ? 'done' : 'failed', text);

    if (action.messageId) {
      try {
        const refreshed = await getActionsByMessageId(action.messageId);
        await ctx.editMessageReplyMarkup({ reply_markup: buildActionsKeyboard(refreshed) });
      } catch (err) {
        this.logger.error(`Failed to refresh action keyboard: ${getErrorMessage(err)}`);
      }
    }

    await ctx.reply(`${ok ? '✅' : '❌'} ${text}`);
  }

  private async callbackQueryHandler(ctx: Context): Promise<void> {
    const { data } = getCallbackQueryData(ctx);

    if (parseReminderCallbackData(data)) {
      await this.handleReminderCallback(ctx);
      return;
    }
    if (parseExerciseCallbackData(data)) {
      await this.handleExerciseCallback(ctx);
      return;
    }
    if (parseEmailEventCallbackData(data)) {
      await this.handleEmailEventCallback(ctx);
      return;
    }

    await ctx.answerCallbackQuery().catch(() => {});
  }

  private async handleReminderCallback(ctx: Context): Promise<void> {
    const { chatId, data } = getCallbackQueryData(ctx);

    const parsed = parseReminderCallbackData(data);
    if (!parsed) {
      await ctx.answerCallbackQuery().catch(() => {});
      return;
    }

    try {
      const reminder = await getReminderById(parsed.reminderId, chatId);
      if (!reminder) {
        await ctx.answerCallbackQuery({ text: 'התזכורת לא נמצאה.', show_alert: true }).catch(() => {});
        return;
      }

      if (parsed.action === 'done') {
        await updateReminderStatus(parsed.reminderId, chatId, 'completed');
        await ctx.editMessageText(`✅ *בוצע*\n${reminder.message}`, { parse_mode: 'Markdown' }).catch(() => {});
        await ctx.answerCallbackQuery({ text: 'סומן כבוצע' }).catch(() => {});
        return;
      }

      const option = parsed.option ?? '1h';
      const snoozeUntil = resolveSnoozeUntil(option);
      await updateReminderStatus(parsed.reminderId, chatId, 'snoozed', snoozeUntil);
      const label = describeSnoozeOption(option);
      await ctx.editMessageText(`😴 *נדחתה ${label}*\n${reminder.message}`, { parse_mode: 'Markdown' }).catch(() => {});
      await ctx.answerCallbackQuery({ text: `נדחתה ${label}` }).catch(() => {});
    } catch (err) {
      this.logger.error(`Error handling reminder callback: ${getErrorMessage(err)}`);
      await ctx.answerCallbackQuery({ text: BUTTON_ERROR_TEXT, show_alert: true }).catch(() => {});
    }
  }

  private async handleExerciseCallback(ctx: Context): Promise<void> {
    const { chatId, data } = getCallbackQueryData(ctx);

    const action = parseExerciseCallbackData(data);
    if (!action) {
      await ctx.answerCallbackQuery().catch(() => {});
      return;
    }

    try {
      switch (action) {
        case 'done': {
          const isFirstToday = await addExercise(chatId);
          await ctx.editMessageText('💪 *נרשם!* כל הכבוד על האימון היום.', { parse_mode: 'Markdown' }).catch(() => {});
          await ctx.answerCallbackQuery({ text: 'האימון נרשם' }).catch(() => {});
          if (isFirstToday) await celebrateStreakRecord(this.bot, chatId);
          break;
        }
        case 'skip':
          await ctx.editMessageText('👌 לא נורא, מדלגים היום.', { parse_mode: 'Markdown' }).catch(() => {});
          await ctx.answerCallbackQuery({ text: 'מדלגים היום' }).catch(() => {});
          break;
        case 'remind':
          await enqueueJob(exerciseReminderJob, {}, { runAt: new Date(Date.now() + EXERCISE_REMIND_DELAY_MS) });
          await ctx.editMessageText('😴 בסדר, אזכיר שוב בעוד שעה.', { parse_mode: 'Markdown' }).catch(() => {});
          await ctx.answerCallbackQuery({ text: 'אזכיר בעוד שעה' }).catch(() => {});
          break;
      }
    } catch (err) {
      this.logger.error(`Error handling exercise callback: ${getErrorMessage(err)}`);
      await ctx.answerCallbackQuery({ text: BUTTON_ERROR_TEXT, show_alert: true }).catch(() => {});
    }
  }

  private async handleEmailEventCallback(ctx: Context): Promise<void> {
    const { data, text } = getCallbackQueryData(ctx);
    const parsed = parseEmailEventCallbackData(data);
    if (!parsed || !isOwner(ctx)) {
      await ctx.answerCallbackQuery().catch(() => {});
      return;
    }

    const emailEvent = await claimEmailEvent(parsed.emailEventId).catch((err) => {
      this.logger.error(`Failed to claim email event: ${getErrorMessage(err)}`);
      return null;
    });
    if (!emailEvent?.event) {
      await ctx.answerCallbackQuery({ text: 'כבר טופל.' }).catch(() => {});
      return;
    }

    const id = parsed.emailEventId;
    try {
      if (parsed.action === 'dismiss') {
        await resolveEmailEvent(id, 'dismissed');
        await ctx.editMessageText(`❌ נדחה\n\n${text}`).catch(() => {});
        await ctx.answerCallbackQuery({ text: 'נדחה' }).catch(() => {});
        return;
      }

      const created = await createEvent(buildCalendarEvent(emailEvent.event));
      await resolveEmailEvent(id, 'added', created.id);
      await ctx.editMessageText(`✅ נוסף ליומן\n\n${text}`).catch(() => {});
      await ctx.answerCallbackQuery({ text: 'נוסף ליומן' }).catch(() => {});
    } catch (err) {
      this.logger.error(`Error handling email event callback: ${getErrorMessage(err)}`);
      await resolveEmailEvent(id, 'pending').catch(() => {});
      await ctx.answerCallbackQuery({ text: BUTTON_ERROR_TEXT, show_alert: true }).catch(() => {});
    }
  }

  private async messageHandler(ctx: Context): Promise<void> {
    if (this.denyIfNotOwner(ctx)) return;
    if (await handleDigestTimeReply(ctx)) return;
    if (await handleDraftEditReply(ctx)) return;
    const { chatId, messageId, text } = getMessageData(ctx);
    if (await this.handlePendingMemoryEdit(ctx, chatId, text)) return;
    if (isJustThanks(text)) {
      await this.setReaction({ chatId, messageId }, THANKS_REACTION);
      return;
    }
    const turn = { chatId, messageId, userText: text };
    await this.runWithLoader(turn, '🤔', () => this.replyWithAgent(turn, withReplyContext(text, getReplyContextText(ctx.message))));
  }

  // A reaction to one of the agent's replies works as a request about that reply.
  private async reactionHandler(ctx: Context, reaction: ControlReaction): Promise<void> {
    const update = ctx.messageReaction;
    if (!update || !isOwner(ctx)) return;
    const turn = { chatId: update.chat.id, messageId: update.message_id };
    const replyText = await getBotReplyText(turn.chatId, turn.messageId);
    if (!replyText) return;

    if (reaction === REMIND_TOMORROW_REACTION) {
      await ctx.reply(await remindTomorrow(replyText).catch((err) => this.describeReactionError(err)));
      return;
    }
    await this.runWithLoader(turn, '👀', () => this.replyWithAgent(turn, buildReactionPrompt(reaction, replyText), { source: 'chatbot-reaction-controls' }));
  }

  private describeReactionError(err: unknown): string {
    this.logger.error(`Failed to set a reminder from a reaction: ${getErrorMessage(err)}`);
    return BUTTON_ERROR_TEXT;
  }

  private async photoHandler(ctx: Context): Promise<void> {
    if (this.denyIfNotOwner(ctx)) return;
    const { chatId, messageId, photo, text } = getMessageData(ctx);
    const image = Array.isArray(photo) ? photo.at(-1) : photo;
    if (!image) return;

    const turn = { chatId, messageId, userText: text };
    await this.runWithLoader(turn, '👀', async () => {
      const imageDataUrl = await this.readFile(image.file_id, fileToDataUrl);
      const prompt = text?.trim() ? text : 'Please take a look at this image and respond helpfully.';
      await this.replyWithAgent(turn, withReplyContext(prompt, getReplyContextText(ctx.message)), { images: [imageDataUrl] });
    });
  }

  private async audioHandler(ctx: Context): Promise<void> {
    if (this.denyIfNotOwner(ctx)) return;
    const { chatId, messageId, audio } = getMessageData(ctx);
    if (!audio) return;

    const turn = { chatId, messageId };
    await this.runWithLoader(turn, '🤔', async () => {
      const transcribedText = await this.readFile(audio.file_id, (filePath) => getTranscriptFromAudio(filePath, 'chatbot-transcription'));
      await this.replyWithAgent({ ...turn, userText: transcribedText }, withReplyContext(transcribedText, getReplyContextText(ctx.message)));
    });
  }

  private async documentHandler(ctx: Context): Promise<void> {
    if (this.denyIfNotOwner(ctx)) return;
    const { chatId, messageId, file, text } = getMessageData(ctx);
    if (!file?.file_id) return;

    const metadata = {
      filename: file.file_name ?? 'telegram-document',
      mimeType: file.mime_type ?? '',
      sizeBytes: file.file_size ?? 0,
    };
    const rejection = getFileSummaryRejection(metadata);
    if (rejection) {
      await ctx.reply(rejection.message);
      return;
    }

    const turn = { chatId, messageId, userText: text };
    await this.runWithLoader(turn, '👀', async () => {
      const prepared = await this.readFile(file.file_id, (localPath) => this.fileSummaryService.prepareSummary({ ...metadata, localPath, caption: text }));
      await this.replyWithAgent(turn, withReplyContext(prepared.prompt, getReplyContextText(ctx.message)), { images: prepared.images });
    });
  }

  // Tells the user the request failed, then rethrows so bot.catch logs it.
  private async runWithLoader({ chatId, messageId }: Turn, reactionEmoji: ReactionTypeEmoji['emoji'], action: () => Promise<void>): Promise<void> {
    const messageLoader = new MessageLoader(this.bot, chatId, messageId, { reactionEmoji });
    try {
      await messageLoader.handleMessageWithLoader(action);
    } catch (err) {
      await this.bot.api.sendMessage(chatId, describeFailure(getFailureReason(err))).catch(() => {});
      throw err;
    }
  }

  private async readFile<T>(fileId: string, use: (localPath: string) => Promise<T>): Promise<T> {
    try {
      return await this.withDownloadedFile(fileId, use);
    } catch (err) {
      throw new UnreadableFileError(getErrorMessage(err), { cause: err });
    }
  }

  private async withDownloadedFile<T>(fileId: string, use: (localPath: string) => Promise<T>): Promise<T> {
    const localPath = await downloadFile(this.bot, fileId, LOCAL_FILES_PATH);
    try {
      return await use(localPath);
    } finally {
      await deleteFile(localPath);
    }
  }

  // The label of the tapped button becomes the user's message, so every confirmation still applies.
  private async nextStepHandler(ctx: Context): Promise<void> {
    const callback = isOwner(ctx) ? parseNextStepCallbackData(ctx.callbackQuery?.data ?? '') : null;
    if (!callback) {
      await ctx.answerCallbackQuery();
      return;
    }
    const { chatId } = getCallbackQueryData(ctx);
    const step = (await claimSavedPrompts(callback.id, chatId))?.[callback.index];
    await ctx.editMessageReplyMarkup().catch(() => {});
    if (!step) {
      await ctx.answerCallbackQuery({ text: EXPIRED_BUTTON_TEXT });
      return;
    }
    await ctx.answerCallbackQuery();
    const { message_id: messageId } = await ctx.reply(step);
    const turn = { chatId, messageId };
    await this.runWithLoader(turn, '🤔', () => this.replyWithAgent(turn, step));
  }

  private async retryHandler(ctx: Context): Promise<void> {
    const callback = isOwner(ctx) ? parseRetryCallbackData(ctx.callbackQuery?.data ?? '') : null;
    if (!callback) {
      await ctx.answerCallbackQuery();
      return;
    }
    const { chatId, messageId } = getCallbackQueryData(ctx);
    const prompt = (await claimSavedPrompts(callback.id, chatId))?.[0];
    await ctx.editMessageReplyMarkup().catch(() => {});
    if (!prompt) {
      await ctx.answerCallbackQuery({ text: EXPIRED_BUTTON_TEXT });
      return;
    }
    if (callback.when === 'now') {
      await ctx.answerCallbackQuery({ text: 'מנסה שוב…' });
      await this.retryTurn({ chatId, messageId, prompt });
      return;
    }
    try {
      await enqueueJob(chatRetryJob, { chatId, messageId, prompt }, { runAt: new Date(Date.now() + RETRY_LATER_MINUTES * 60_000) });
      await ctx.answerCallbackQuery({ text: `אנסה שוב בעוד ${RETRY_LATER_MINUTES} דקות` });
    } catch (err) {
      this.logger.error(`Failed to queue a retry: ${getErrorMessage(err)}`);
      await ctx.answerCallbackQuery({ text: BUTTON_ERROR_TEXT, show_alert: true }).catch(() => {});
    }
  }

  async retryTurn({ chatId, messageId, prompt }: Turn & { readonly prompt: string }): Promise<void> {
    const turn = { chatId, messageId };
    await this.runWithLoader(turn, '🤔', () => this.replyWithAgent(turn, prompt));
  }

  private async replyWithAgent({ chatId, messageId, userText }: Turn, prompt: string, options?: ProcessMessageOptions): Promise<void> {
    // Picked while the agent works, so it is ready when the reply is.
    const friendlyReaction = userText?.trim() ? pickFriendlyReaction(userText) : undefined;
    const toolStatus = new ToolStatusReporter(this.bot.api, chatId);
    const tracker = new TurnTracker();
    const replyStream = new ReplyStream(new MessageStreamer(this.bot.api, chatId), () => toolStatus.hide());
    let response: ChatbotResponse;
    try {
      response = await this.chatbotService.processMessage(prompt, chatId, { source: 'chatbot-chat', ...options, callbacks: [toolStatus, tracker, replyStream] });
    } finally {
      // Removed before the reply is sent, and also when the turn fails
      await Promise.all([toolStatus.dispose(), replyStream.stop()]);
    }

    // Images aren't saved, so a turn that had some can't run again from a button.
    const canRetry = !tracker.mayHaveChanged && !options?.images?.length;
    if (response.failure) {
      await this.sendFailure(chatId, response.failure, tracker.mayHaveChanged, canRetry ? prompt : undefined);
      return;
    }

    const retryKeyboard = tracker.hasUnavailableTool && canRetry ? await this.createRetryKeyboard(chatId, prompt) : undefined;
    const receipts = buildReceipts(response.toolResults);
    const sent = await this.handleBotResponse(chatId, response, { keyboard: retryKeyboard, isReceiptEnough: receipts.length > 0 });
    for (const receipt of receipts) await sendReceipt(this.bot, chatId, receipt);
    // Not awaited, so a slow pick never holds back the next message.
    if (friendlyReaction) void this.showFriendlyReaction({ chatId, messageId }, friendlyReaction);
    if (hasLoggedRecordWorkout(response.toolResults)) await celebrateStreakRecord(this.bot, chatId);
    // After the reply, so the user sees it first. The job worker summarizes the videos in the background.
    await queueVideoSummaries({ chatId, messageId, toolResults: response.toolResults });
    // Not awaited, so the next message doesn't wait for the suggestions.
    if (sent && !retryKeyboard && !receipts.length) void this.addNextSteps(chatId, sent.message_id, prompt, response.message);
  }

  private async sendFailure(chatId: number, reason: FailureReason, mayHaveChanged: boolean, retryPrompt?: string): Promise<void> {
    const keyboard = retryPrompt ? await this.createRetryKeyboard(chatId, retryPrompt) : undefined;
    await this.bot.api.sendMessage(chatId, describeFailure(reason, mayHaveChanged), { reply_markup: keyboard });
  }

  private async createRetryKeyboard(chatId: number, prompt: string): Promise<InlineKeyboard | undefined> {
    try {
      return await buildRetryKeyboard(chatId, prompt);
    } catch (err) {
      this.logger.error(`Failed to save a retry: ${getErrorMessage(err)}`);
      return undefined;
    }
  }

  private async addNextSteps(chatId: number, messageId: number, prompt: string, reply: string): Promise<void> {
    try {
      const keyboard = await buildNextStepsKeyboard({ chatId, prompt, reply });
      if (keyboard) await this.bot.api.editMessageReplyMarkup(chatId, messageId, { reply_markup: keyboard });
    } catch (err) {
      this.logger.warn(`Failed to suggest next steps: ${getErrorMessage(err)}`);
    }
  }

  private async showFriendlyReaction(turn: Turn, pick: ReturnType<typeof pickFriendlyReaction>): Promise<void> {
    const emoji = await pick;
    if (emoji) await this.setReaction(turn, emoji);
  }

  private async setReaction({ chatId, messageId }: Turn, emoji: ReactionTypeEmoji['emoji']): Promise<void> {
    await this.bot.api.setMessageReaction(chatId, messageId, [{ type: 'emoji', emoji }]).catch((err) => this.logger.warn(`Failed to react to a message: ${getErrorMessage(err)}`));
  }

  private async handleBotResponse(
    chatId: number,
    { message: replyText, toolResults }: ChatbotResponse,
    { keyboard, isReceiptEnough }: { readonly keyboard?: InlineKeyboard; readonly isReceiptEnough: boolean },
  ): Promise<Message | undefined> {
    this.logger.log(`bot response for chatId ${chatId}: ${replyText}`);
    await this.sendToolImages(chatId, toolResults, replyText);
    const isSkipped = isReceiptEnough && replyText.trim() === RECEIPT_ONLY_REPLY;
    const sent = isSkipped ? undefined : await sendRichMessage(this.bot, chatId, replaceRemoteMedia(replyText), keyboard ? { reply_markup: keyboard } : {});
    if (sent) await saveBotReply(chatId, sent.message_id, replyText).catch((err) => this.logger.warn(`Failed to save a reply for reactions: ${getErrorMessage(err)}`));
    await sendDraftApprovals(this.bot, chatId, toolResults);
    return sent;
  }

  private async sendToolImages(chatId: number, toolResults: ChatbotResponse['toolResults'], replyText: string): Promise<void> {
    const images = await buildToolImages(toolResults, replyText);
    for (const { fileName, image } of images) {
      try {
        await this.bot.api.sendPhoto(chatId, new InputFile(image, fileName));
      } catch (err) {
        this.logger.error(`Failed to send tool image ${fileName}: ${getErrorMessage(err)}`);
      }
    }
  }
}
