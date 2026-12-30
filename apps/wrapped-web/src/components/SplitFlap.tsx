import { useEffect, useState } from 'react';
import { soundtrack } from '../lib/soundtrack';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const FLIP_MS = 45;

type Props = {
  readonly text: string;
  readonly width: number;
  readonly delayMs: number;
};

// An airport board row: every letter flips a few times before it settles.
export function SplitFlap({ text, width, delayMs }: Props) {
  const target = text.toUpperCase().padEnd(width).slice(0, width);
  const [flips, setFlips] = useState(-1);
  const lastFlip = width + 8;

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    const timeout = setTimeout(() => {
      let count = 0;
      interval = setInterval(() => {
        setFlips(++count);
        if (count % 2) soundtrack.click();
        if (count >= lastFlip) clearInterval(interval);
      }, FLIP_MS);
    }, delayMs);
    return () => {
      clearTimeout(timeout);
      clearInterval(interval);
    };
  }, [delayMs, lastFlip]);

  const getLetter = (letter: string, i: number) => {
    if (flips < 0) return ' ';
    if (flips >= i + 8 || letter === ' ') return letter;
    return LETTERS[(flips * 7 + i * 5) % LETTERS.length];
  };

  return (
    <div className="flap" dir="ltr" aria-label={text}>
      {[...target].map((letter, i) => (
        <span key={i} aria-hidden="true">
          {getLetter(letter, i)}
        </span>
      ))}
    </div>
  );
}
