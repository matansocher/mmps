import { useEffect, useState } from 'react';
import { Cat } from '../components/Cat';
import { Confetti } from '../components/Confetti';
import { useTimeline } from '../lib/hooks';
import { soundtrack } from '../lib/soundtrack';
import { haptic } from '../lib/telegram';
import type { SceneProps } from './types';

const COUNTDOWN = 3;
const GAME_SECONDS = 8;
const SECONDS = Array.from({ length: COUNTDOWN + GAME_SECONDS }, (_, i) => (i + 1) * 1000);

// Two players, one phone: each pets the cat on their own half of the screen.
export function PettingScene({ story, onDone }: SceneProps) {
  const { cast } = story.extras;
  const [isReady, setIsReady] = useState(false);
  const [mine, setMine] = useState(0);
  const [theirs, setTheirs] = useState(0);
  const seconds = useTimeline(SECONDS, isReady);
  const isPlaying = isReady && seconds >= COUNTDOWN && seconds < SECONDS.length;
  const isOver = seconds === SECONDS.length;

  useEffect(() => {
    if (!isReady) return;
    if (isOver) {
      soundtrack.win();
      haptic('heavy');
      onDone();
    } else if (seconds < COUNTDOWN) {
      soundtrack.thud(1.6);
    } else if (seconds === COUNTDOWN) {
      soundtrack.ping();
    }
  }, [isReady, isOver, seconds, onDone]);

  if (!cast) return null;

  const pet = (add: (update: (count: number) => number) => void) => {
    if (!isPlaying) return;
    add((count) => count + 1);
    soundtrack.click();
    haptic('light');
  };
  const getResult = () => {
    if (mine === theirs) return 'תיקו. אף אחד מכם לא מספיק טוב.';
    return `${cast.pet} בחר ב־${mine > theirs ? cast.me : cast.partner}`;
  };
  const getClock = () => {
    if (!isReady) return null;
    return seconds < COUNTDOWN ? COUNTDOWN - seconds : SECONDS.length - seconds;
  };

  if (isOver) {
    return (
      <section className="scene petting">
        <h2 className="slam">{getResult()}</h2>
        <div className="speaker">
          <Cat />
        </div>
        <p className="lead">
          {cast.me} {mine} · {cast.partner} {theirs}
        </p>
        <p>{mine + theirs} ליטופים ב־{GAME_SECONDS} שניות. הוא יעמיד פנים שזה לא היה נעים.</p>
        <Confetti />
      </section>
    );
  }

  return (
    <section className="scene petting">
      <button type="button" className="side me" onPointerDown={() => pet(setMine)}>
        <b>{mine}</b>
        {cast.me}
      </button>
      <button type="button" className="side partner" onPointerDown={() => pet(setTheirs)}>
        <b>{theirs}</b>
        {cast.partner}
      </button>
      <div className={isPlaying ? 'prize purring' : 'prize'}>
        <h2 key={seconds} className={isReady ? 'slam' : ''}>
          {getClock() ?? 'מי מלטף טוב יותר?'}
        </h2>
        <Cat />
        {isReady ? (
          <p className="lead">{isPlaying ? 'ללטף! מהר!' : 'להתכונן…'}</p>
        ) : (
          <>
            <p className="lead">כל אחד מקיש בצד שלו. {GAME_SECONDS} שניות.</p>
            <button type="button" className="replay" onClick={() => setIsReady(true)}>
              מוכנים
            </button>
          </>
        )}
      </div>
    </section>
  );
}
