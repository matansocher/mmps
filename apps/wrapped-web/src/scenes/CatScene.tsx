import { useEffect, useState } from 'react';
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
        <svg viewBox="0 0 300 290" aria-hidden="true">
          <path className="tail" d="M212 262 C275 262 292 214 268 172 C262 160 246 168 252 180 C266 212 250 236 208 232Z" fill="#1c1216" />
          <path d="M150 128 C90 128 66 214 74 290 L226 290 C234 214 210 128 150 128Z" fill="#1c1216" />
          <path d="M88 104 L82 36 Q84 26 94 34 L128 58 Q150 52 172 58 L206 34 Q216 26 218 36 L212 104 C214 146 184 166 150 166 C116 166 86 146 88 104Z" fill="#1c1216" />
          <path d="M96 62 L95 48 L112 60Z M204 62 L205 48 L188 60Z" fill="#f7a8b8" />
          <g className="eyes">
            <ellipse cx="122" cy="108" rx="15" ry="16" fill="#ffd400" />
            <ellipse cx="178" cy="108" rx="15" ry="16" fill="#ffd400" />
            <ellipse cx="122" cy="108" rx="4.5" ry="13" fill="#1c1216" />
            <ellipse cx="178" cy="108" rx="4.5" ry="13" fill="#1c1216" />
          </g>
          <path d="M143 130 h14 l-7 8Z" fill="#f7a8b8" />
          <path d="M150 138 q-6 9 -14 5 M150 138 q6 9 14 5 M104 132 l-40 -6 M104 140 l-38 6 M196 132 l40 -6 M196 140 l38 6" fill="none" stroke="#f7a8b8" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M132 290 q-2 -34 4 -56 M168 290 q2 -34 -4 -56" fill="none" stroke="#3d2a31" strokeWidth="3" strokeLinecap="round" />
        </svg>
        {pets > 0 && (
          <span key={pets} className="heart" style={{ '--x': (pets * 17) % 40 } as React.CSSProperties}>
            ❤️
          </span>
        )}
      </button>
    </section>
  );
}
