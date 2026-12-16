import { describe, expect, test, vi } from 'vitest';
import { Run } from './engine';

describe('keyboard timing', () => {
  const note = { time: 1, lanes: [0], duration: 0 };
  test.each([1, 0.5])('uses real-time hit windows at %sx', (speed) => {
    const run = new Run([note, { ...note, time: 2 }, { ...note, time: 3 }], speed, vi.fn());
    run.press(0, 1 - 0.054 * speed, false);
    run.release(0, 1);
    run.press(0, 2 + 0.1 * speed, false);
    run.advance(3 + 0.136 * speed);
    expect([run.perfect, run.good, run.missed, run.score, run.longest, run.streak]).toEqual([1, 1, 1, 170, 2, 0]);
  });
  test('does not steal the next note after skipping a fast attack', () => {
    const run = new Run([note, { ...note, time: 1.12, lanes: [1] }], 1, vi.fn());
    run.press(1, 1.119, false);
    expect([run.perfect, run.missed]).toEqual([1, 1]);
  });
  test('requires fresh taps for a chord and breaks the streak on an early release', () => {
    const run = new Run([{ ...note, lanes: [0, 2], duration: 0.55 }], 1, vi.fn());
    run.press(0, 0.5, false);
    run.press(2, 1, false);
    expect(run.index).toEqual(0);
    run.release(0, 1);
    run.press(0, 1.03, false);
    run.release(2, 1.2);
    run.advance(2);
    expect([run.score, run.streak, run.dropped]).toEqual([200, 0, 1]);
  });
  test('strum requires the exact frets and awards a sustain once', () => {
    const run = new Run([{ ...note, lanes: [0, 1], duration: 0.6 }], 1, vi.fn());
    for (const key of [0, 1, 2]) run.press(key, 0.6, true);
    run.press(5, 0.95, true);
    expect(run.index).toEqual(0);
    run.release(2, 0.97);
    run.press(5, 1, true);
    run.advance(1.6);
    run.advance(2);
    expect([run.perfect, run.score, run.mistakes]).toEqual([1, 250, 1]);
  });
  test('caps the multiplier and resets it on a miss', () => {
    const run = new Run(
      Array.from({ length: 42 }, (_, i) => ({ ...note, time: i + 1 })),
      1,
      vi.fn(),
    );
    for (let i = 1; i <= 41; i++) {
      run.press(0, i, false);
      run.release(0, i + 0.1);
    }
    expect(run.score).toEqual(10400);
    run.advance(43);
    expect(run.multiplier).toEqual(1);
  });
});
