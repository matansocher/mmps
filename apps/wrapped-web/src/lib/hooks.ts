import { useEffect, useRef, useState } from 'react';

// Returns how many of the given moments (ms since `isRunning` became true) have passed.
export function useTimeline(moments: readonly number[], isRunning = true): number {
  const [phase, setPhase] = useState(0);
  const key = moments.join();
  useEffect(() => {
    if (!isRunning) return;
    const timers = key.split(',').map((moment, i) => setTimeout(() => setPhase(i + 1), Number(moment)));
    return () => timers.forEach(clearTimeout);
  }, [key, isRunning]);
  return phase;
}

// A quiz of a few rounds: a pick stays on screen for `replyMs`, then the next round starts.
export function useRounds(count: number, replyMs: number, onOver: () => void) {
  const [answers, setAnswers] = useState<readonly string[]>([]);
  const [round, setRound] = useState(0);
  const isOver = round >= count;
  const isAnswered = answers.length > round;

  useEffect(() => {
    if (!isAnswered) return;
    const timer = setTimeout(() => setRound(round + 1), replyMs);
    return () => clearTimeout(timer);
  }, [isAnswered, round, replyMs]);

  useEffect(() => {
    if (isOver) onOver();
  }, [isOver, onOver]);

  const pick = (answer: string) => setAnswers([...answers.slice(0, round), answer]);
  return { round, picked: answers[round] ?? null, answers, pick, isOver };
}

export function useCountUp(target: number, durationMs: number, isRunning = true): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!isRunning) return;
    const startedAt = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, now - startedAt) / durationMs);
      setValue(Math.round(target * (1 - (1 - progress) ** 4)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs, isRunning]);
  return value;
}

// Calls back on every animation frame with the seconds since mount.
export function useFrame(callback: (seconds: number) => void): void {
  const latest = useRef(callback);
  useEffect(() => {
    latest.current = callback;
  });
  useEffect(() => {
    const startedAt = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      latest.current(Math.max(0, now - startedAt) / 1000);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
}
