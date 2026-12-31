import { useEffect, useState } from 'react';
import { Cat } from '../components/Cat';
import { useTimeline } from '../lib/hooks';
import { soundtrack } from '../lib/soundtrack';
import { haptic } from '../lib/telegram';
import type { SceneProps } from './types';

const FIRST_ENTRY_MS = 900;
const ENTRY_MS = 3000;
const PURR_MS = 1300;

// The year from the point of view of the cat who stayed behind. It can be petted.
export function CatScene({ story, onDone }: SceneProps) {
  const diary = story.extras.petDiary;
  const entries = diary?.entries ?? [];
  const phase = useTimeline(entries.map((_, i) => FIRST_ENTRY_MS + i * ENTRY_MS));
  const [pets, setPets] = useState(0);
  const [isPurring, setIsPurring] = useState(false);
  const entry = entries[phase - 1];

  useEffect(() => {
    if (phase === 0) return;
    soundtrack.ping();
    if (phase === entries.length) onDone();
  }, [phase, entries.length, onDone]);

  useEffect(() => {
    if (!pets) return;
    setIsPurring(true);
    const timer = setTimeout(() => setIsPurring(false), PURR_MS);
    return () => clearTimeout(timer);
  }, [pets]);

  const pet = () => {
    setPets(pets + 1);
    soundtrack.purr();
    haptic('light');
  };

  if (!diary) return null;

  return (
    <section className="scene cat">
      <h2>{diary.title}</h2>
      <div className="diary" aria-live="polite">
        {entry && (
          <div key={phase} className="rise">
            <b>יום {entry.day}</b>
            <p>{entry.text}</p>
          </div>
        )}
      </div>
      <button type="button" className={isPurring ? 'pet petted' : 'pet'} onClick={pet} aria-label="ללטף את החתול">
        <Cat />
        {pets > 0 && (
          <span key={pets} className="heart" style={{ '--x': (pets * 17) % 40 } as React.CSSProperties}>
            ❤️
          </span>
        )}
      </button>
    </section>
  );
}
