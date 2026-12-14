export const LEARNER_DB_NAME = 'Learner';
export const LEARNER_PROGRESS_COLLECTION = 'Progress';

/** Bounded retries for revision-guarded compare-and-swap merges. */
export const LEARNER_MAX_MERGE_RETRIES = 5;

export const LEARNER_PRACTICE_ATTEMPTS_COLLECTION = 'PracticeAttempts';
export const LEARNER_PRACTICE_STATS_COLLECTION = 'PracticeStats';

export const PRACTICE_ANSWER_MAX_CHARS = 4000;
export const PRACTICE_FOLLOWUP_MAX_CHARS = 2000;
export const PRACTICE_MAX_FOLLOWUPS = 30;
export const PRACTICE_AUDIO_MAX_BYTES = 8 * 1024 * 1024;
// Graded scores below this mark the lesson 'fuzzy' so it resurfaces in Review.
export const PRACTICE_FUZZY_THRESHOLD = 60;
export const PRACTICE_CORRECT_THRESHOLD = 80;
export const PRACTICE_PARTIAL_THRESHOLD = 50;
// Questions asked this recently are never picked again.
export const PRACTICE_RECENT_WINDOW = 5;
