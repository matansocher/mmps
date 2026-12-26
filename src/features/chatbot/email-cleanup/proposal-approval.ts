import type { Context } from 'grammy';
import { MY_USER_ID } from '@core/config';
import { chunk, getErrorMessage, Logger } from '@core/utils';
import { trashEmail } from '@services/gmail';
import type { ChatbotService } from '../chatbot.service';
import { buildProposalOptions, buildProposalText, formatEmailCount } from './proposal-message';
import { claimCleanupProposal, markCleanupProposalTrashed, reopenCleanupProposal } from './proposal.repository';
import type { CleanupProposal, SuspectedEmail } from './types';

const logger = new Logger('chatbot:email-cleanup');

const TRASH_CONCURRENCY = 5;

// Returns the emails that could not be trashed.
async function trashEmails(emails: ReadonlyArray<SuspectedEmail>): Promise<SuspectedEmail[]> {
  const failed: SuspectedEmail[] = [];
  for (const group of chunk([...emails], TRASH_CONCURRENCY)) {
    const outcomes = await Promise.allSettled(group.map((email) => trashEmail(email.id)));
    failed.push(...group.filter((_, index) => outcomes[index].status === 'rejected'));
  }
  return failed;
}

async function deleteProposedEmails(ctx: Context, { _id, emails }: CleanupProposal, chatbotService: ChatbotService): Promise<void> {
  const failed = await trashEmails(emails);
  const trashed = emails.filter((email) => !failed.includes(email));
  logger.log(`Trashed ${trashed.length} of ${emails.length} emails after confirmation`);

  if (failed.length) {
    await reopenCleanupProposal(_id, failed);
    const header = `⚠️ העברתי לאשפה ${formatEmailCount(trashed.length)}, אבל ההעברה נכשלה עבור ${formatEmailCount(failed.length)}. עדיין בתיבת הדואר:`;
    await ctx.editMessageText(buildProposalText(header, failed), buildProposalOptions(_id, failed.length));
  } else {
    // The emails are already in trash: a failed status write must not look like a failed delete.
    await markCleanupProposalTrashed(_id).catch((err) => logger.error(`Failed to mark cleanup proposal as trashed: ${getErrorMessage(err)}`));
    await ctx.editMessageText(buildProposalText(`🧹 העברתי לאשפה ${formatEmailCount(trashed.length)}:`, trashed));
  }

  if (trashed.length) {
    await chatbotService.recordProactiveMessage(MY_USER_ID, buildProposalText(`🧹 העברתי לאשפה ${formatEmailCount(trashed.length)}:`, trashed), 'email-cleanup', { untrusted: true });
  }
}

export async function handleEmailCleanupCallback(ctx: Context, chatbotService: ChatbotService): Promise<void> {
  const match = /^emailcleanup:(delete|keep):([a-f0-9]{24})$/.exec(ctx.callbackQuery?.data ?? '');
  if (!match || ctx.from?.id !== MY_USER_ID) {
    await ctx.answerCallbackQuery();
    return;
  }
  const [, action, id] = match;
  const proposal = await claimCleanupProposal(id, action === 'delete' ? 'processing' : 'kept');
  if (!proposal) {
    await ctx.answerCallbackQuery({ text: 'המיילים האלה כבר טופלו.' });
    return;
  }
  await ctx.answerCallbackQuery({ text: action === 'delete' ? 'מתבצעת מחיקה…' : 'נשארו בתיבה' }).catch(() => {});
  if (action === 'keep') {
    await ctx.editMessageText(buildProposalText(`👌 השארתי בתיבה ${formatEmailCount(proposal.emails.length)}:`, proposal.emails));
    return;
  }
  await deleteProposedEmails(ctx, proposal, chatbotService);
}
