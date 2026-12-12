import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QUIZZES } from './quizzes';
import { advanceRound, answerRound, correctCount, createRound, isFinished, isPassed, loadRound, loadSparkSettings, missedQuestions, roundSize, saveRound, saveSparkSettings, sparkPool } from './spark';
import type { SparkRound } from './spark';

const LESSON = 'system-design:caching';
const OTHER_LESSON = 'ai-engineering:rag';

function fakeStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

function play(round: SparkRound, correct: ReadonlyArray<boolean>): SparkRound {
  return correct.reduce((current, right) => {
    const { answerIndex } = current.items[current.index].question;
    return advanceRound(answerRound(current, right ? answerIndex : answerIndex === 0 ? 1 : 0));
  }, round);
}

describe('quiz bank', () => {
  it('has unique question text, which stored rounds rely on', () => {
    expect(new Set(QUIZZES.map((q) => q.question)).size).toEqual(QUIZZES.length);
  });
});

describe('roundSize()', () => {
  it.each([
    { count: 5 as const, pool: 100, expected: 5 },
    { count: 10 as const, pool: 4, expected: 4 },
    { count: 'all' as const, pool: 37, expected: 37 },
    { count: 10 as const, pool: 0, expected: 0 },
  ])('returns $expected for $count from a pool of $pool', ({ count, pool, expected }) => {
    expect(roundSize(count, pool)).toEqual(expected);
  });
});

describe('createRound()', () => {
  it('uses only the selected lessons and never repeats a question', () => {
    const pool = sparkPool(new Set([LESSON, OTHER_LESSON]));
    const round = createRound(pool, 'all');
    expect(new Set(round.items.map((i) => i.question.biteId))).toEqual(new Set([LESSON, OTHER_LESSON]));
    expect(new Set(round.items.map((i) => i.question.question)).size).toEqual(pool.length);
  });

  it('keeps every option exactly once', () => {
    createRound(QUIZZES, 20).items.forEach(({ question, optionOrder }) => {
      expect([...optionOrder].sort()).toEqual([...question.options.keys()]);
    });
  });

  it('gives different rounds for different random sequences', () => {
    const texts = (value: number) => createRound(QUIZZES, 10, () => value).items.map((i) => i.question.question);
    expect(texts(0.1)).not.toEqual(texts(0.8));
  });
});

describe('playing a round', () => {
  const start = createRound(QUIZZES, 5);

  it('ignores a second answer and refuses to skip an unanswered question', () => {
    const answered = answerRound(start, 1);
    expect(answerRound(answered, 2)).toBe(answered);
    expect(advanceRound(start)).toBe(start);
  });

  it('scores the round and lists the missed questions', () => {
    const round = play(start, [true, false, true, true, false]);
    expect(isFinished(round)).toEqual(true);
    expect(correctCount(round)).toEqual(3);
    expect(isPassed(round)).toEqual(false);
    expect(missedQuestions(round)).toEqual([start.items[1].question, start.items[4].question]);
  });
});

describe('storage', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', fakeStorage());
    vi.stubGlobal('sessionStorage', fakeStorage());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('restores rounds that are in progress, answered, or finished', () => {
    const start = createRound(QUIZZES, 5);
    [start, answerRound(start, 0), play(start, [true, false]), play(start, [true, true, true, true, true])].forEach((round) => {
      saveRound(round);
      expect(loadRound()).toEqual(round);
    });
    saveRound(null);
    expect(loadRound()).toBeNull();
  });

  it.each(['not json', '{}', '{"items":[{"question":"retired question","optionOrder":[0,1]}],"answers":[],"index":0}'])('ignores an unusable stored round: %s', (raw) => {
    sessionStorage.setItem('learner:spark-round:v1', raw);
    expect(loadRound()).toBeNull();
  });

  it('restores settings and drops unknown lessons and counts', () => {
    expect(loadSparkSettings()).toBeNull();
    saveSparkSettings({ count: 20, biteIds: [LESSON, 'gone:lesson'] });
    expect(loadSparkSettings()).toEqual({ count: 20, biteIds: [LESSON] });
    localStorage.setItem('learner:spark-settings:v1', JSON.stringify({ count: 7, biteIds: [LESSON] }));
    expect(loadSparkSettings()).toEqual({ count: 10, biteIds: [LESSON] });
  });
});
