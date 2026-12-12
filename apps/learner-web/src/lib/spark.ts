import { getBite } from './bites';
import { QUIZZES } from './quizzes';
import type { QuizQuestion } from './types';

export const SPARK_COUNTS = [5, 10, 20, 'all'] as const;

export type SparkCount = (typeof SPARK_COUNTS)[number];

export type SparkSettings = {
  readonly count: SparkCount;
  readonly biteIds: ReadonlyArray<string>;
};

export type SparkItem = {
  readonly question: QuizQuestion;
  readonly optionOrder: ReadonlyArray<number>; // shuffled indexes into question.options
};

// Frozen when the round starts, so a progress sync can't swap questions mid-round.
export type SparkRound = {
  readonly items: ReadonlyArray<SparkItem>;
  readonly answers: ReadonlyArray<number>; // chosen original option index per answered item
  readonly index: number; // equals items.length once the round is finished
};

export const DEFAULT_SPARK_COUNT: SparkCount = 10;
const PASS_RATIO = 0.7;

function shuffle<T>(values: ReadonlyArray<T>, random: () => number): T[] {
  const items = [...values];
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function sparkPool(biteIds: ReadonlySet<string>): QuizQuestion[] {
  return QUIZZES.filter((q) => biteIds.has(q.biteId));
}

export function roundSize(count: SparkCount, poolSize: number): number {
  return count === 'all' ? poolSize : Math.min(count, poolSize);
}

export function createRound(pool: ReadonlyArray<QuizQuestion>, count: SparkCount, random: () => number = Math.random): SparkRound {
  const questions = shuffle(pool, random).slice(0, roundSize(count, pool.length));
  return { items: questions.map((question) => ({ question, optionOrder: shuffle([...question.options.keys()], random) })), answers: [], index: 0 };
}

export function answerRound(round: SparkRound, optionIndex: number): SparkRound {
  if (isFinished(round) || round.answers.length > round.index) return round;
  return { ...round, answers: [...round.answers, optionIndex] };
}

export function advanceRound(round: SparkRound): SparkRound {
  if (round.answers.length <= round.index) return round;
  return { ...round, index: round.index + 1 };
}

export function isFinished(round: SparkRound): boolean {
  return round.index >= round.items.length;
}

export function missedQuestions(round: SparkRound): QuizQuestion[] {
  return round.items.filter((item, i) => i < round.answers.length && round.answers[i] !== item.question.answerIndex).map((item) => item.question);
}

export function correctCount(round: SparkRound): number {
  return round.answers.length - missedQuestions(round).length;
}

export function isPassed(round: SparkRound): boolean {
  return correctCount(round) / round.items.length >= PASS_RATIO;
}

const SETTINGS_KEY = 'learner:spark-settings:v1';

export function loadSparkSettings(): SparkSettings | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null') as Partial<SparkSettings> | null;
    if (!parsed || !Array.isArray(parsed.biteIds)) return null;
    const known = new Set(QUIZZES.map((q) => q.biteId));
    const biteIds = parsed.biteIds.filter((id) => known.has(id));
    if (biteIds.length === 0) return null;
    return { count: SPARK_COUNTS.find((count) => count === parsed.count) ?? DEFAULT_SPARK_COUNT, biteIds };
  } catch {
    return null;
  }
}

export function saveSparkSettings(settings: SparkSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // non-fatal
  }
}

// sessionStorage: survives opening a lesson mid-round, but not closing the app.
const ROUND_KEY = 'learner:spark-round:v1';

type StoredRound = {
  readonly items: ReadonlyArray<{ readonly question: string; readonly optionOrder: ReadonlyArray<number> }>;
  readonly answers: ReadonlyArray<number>;
  readonly index: number;
};

function isPermutation(order: ReadonlyArray<number>, length: number): boolean {
  return order.length === length && new Set(order).size === length && order.every((i) => Number.isInteger(i) && i >= 0 && i < length);
}

// Questions have no id, so they are stored by text. Returns null if the bank changed under a stored round.
export function loadRound(): SparkRound | null {
  try {
    const stored = JSON.parse(sessionStorage.getItem(ROUND_KEY) ?? 'null') as StoredRound | null;
    if (!stored || stored.items.length === 0) return null;
    const byText = new Map(QUIZZES.map((q) => [q.question, q]));
    const items = stored.items.flatMap(({ question: text, optionOrder }) => {
      const question = byText.get(text);
      return question && isPermutation(optionOrder, question.options.length) ? [{ question, optionOrder }] : [];
    });
    const { answers, index } = stored;
    const positionValid = Number.isInteger(index) && index >= 0 && index <= items.length && (answers.length === index || (answers.length === index + 1 && index < items.length));
    if (items.length !== stored.items.length || !positionValid) return null;
    return { items, answers, index };
  } catch {
    return null;
  }
}

export function saveRound(round: SparkRound | null): void {
  try {
    if (!round) {
      sessionStorage.removeItem(ROUND_KEY);
      return;
    }
    const stored: StoredRound = {
      items: round.items.map(({ question, optionOrder }) => ({ question: question.question, optionOrder })),
      answers: round.answers,
      index: round.index,
    };
    sessionStorage.setItem(ROUND_KEY, JSON.stringify(stored));
  } catch {
    // non-fatal
  }
}

export function lessonTitle(biteId: string): string {
  return getBite(biteId)?.title ?? biteId;
}
