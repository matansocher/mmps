import { useEffect, useState } from 'react';
import { Confetti } from '../components/Confetti';
import { useCountUp, useTimeline } from '../lib/hooks';
import { soundtrack } from '../lib/soundtrack';
import { haptic } from '../lib/telegram';
import type { SceneProps } from './types';

const COUNT_MS = 2600;

function getVerdict(guess: number, actual: number): string {
  const distance = Math.abs(guess - actual);
  if (distance === 0) return 'בול. זה כבר מפחיד.';
  if (distance <= 10) return `פספסת ב־${distance}. מישהו פה מכיר את עצמו.`;
  if (guess < actual) return `ניחשת ${guess}. אתה הרבה יותר טוב ממה שאתה חושב.`;
  return `ניחשת ${guess}. אהבנו את הביטחון.`;
}

export function Guess({ story, onDone }: SceneProps) {
  const [guess, setGuess] = useState(100);
  const [isLocked, setIsLocked] = useState(false);
  const actual = story.workouts?.days.length ?? 0;
  const previous = story.workouts?.previousYearDays ?? 0;
  const count = useCountUp(actual, COUNT_MS, isLocked);
  const isRevealed = useTimeline([COUNT_MS], isLocked) > 0;

  useEffect(() => {
    if (!isRevealed) return;
    soundtrack.win();
    haptic('heavy');
    onDone();
  }, [isRevealed, onDone]);

  const change = (value: number) => {
    setGuess(value);
    soundtrack.click();
  };

  return (
    <section className="scene guess">
      <h2>{isLocked ? 'ימי אימון ב־' + story.year : 'חימום קטן. בכמה ימים התאמנת השנה?'}</h2>
      <output className={isRevealed ? 'giant slam' : 'giant'}>{isLocked ? count : guess}</output>
      {!isLocked && (
        <div className="controls">
          <input type="range" dir="ltr" min={0} max={365} value={guess} aria-label="הניחוש שלך" onChange={(e) => change(Number(e.target.value))} />
          <button type="button" onClick={() => setIsLocked(true)}>
            זה הניחוש שלי
          </button>
        </div>
      )}
      {isRevealed && (
        <div className="rise">
          <p className="lead">{getVerdict(guess, actual)}</p>
          {previous > 0 && actual > previous && (
            <p>
              {actual - previous} יותר ממה שנרשם ב־{story.year - 1}
            </p>
          )}
        </div>
      )}
      {isRevealed && <Confetti />}
    </section>
  );
}
