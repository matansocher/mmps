export { EMAIL_CLEANUP_CALLBACK_PREFIX } from './constants';
export type { CleanupProposal, CleanupProposalStatus, SuspectedEmail } from './types';
export { createCleanupProposal, deleteCleanupProposal, ensureCleanupProposalIndexes, getProposedEmailStatuses } from './proposal.repository';
export { ensureSpamCheckIndexes, getPassedEmailIds, markEmailsPassed } from './spam-check.repository';
export { buildProposalOptions, buildProposalText, formatEmailCount, MAX_EMAILS_PER_PROPOSAL } from './proposal-message';
export { handleEmailCleanupCallback } from './proposal-approval';
