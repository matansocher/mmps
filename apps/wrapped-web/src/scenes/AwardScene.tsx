import { useEffect } from 'react';
import { Confetti } from '../components/Confetti';
import { useTimeline } from '../lib/hooks';
import { soundtrack } from '../lib/soundtrack';
import { haptic } from '../lib/telegram';
import type { SceneProps } from './types';

const FIRST_REASON_MS = 1600;
const REASON_MS = 1900;

export function AwardScene({ story, onDone }: SceneProps) {
  const { cast, award = [] } = story.extras;
  const phase = useTimeline([...award, null].map((_, i) => FIRST_REASON_MS + i * REASON_MS));
  const isSigned = phase > award.length;

  useEffect(() => {
    if (phase === 0) return;
    if (isSigned) {
      soundtrack.win();
      soundtrack.meow(0.5);
      haptic('heavy');
      onDone();
    } else {
      soundtrack.ping();
    }
  }, [phase, isSigned, onDone]);

  if (!cast) return null;

  return (
    <section className="scene award">
      <article className="diploma">
        <p>פרס {cast.pet} לאשת השנה {story.year} מוענק ל־</p>
        <h2 className="slam">{cast.partner}</h2>
        <ul>
          {award.slice(0, phase).map((reason) => (
            <li key={reason} className="rise">
              {reason}
            </li>
          ))}
        </ul>
        <footer>{isSigned && <span className="paw slam">🐾</span>}</footer>
        <small>חתימת הוועדה: {cast.pet}, יו״ר, חבר יחיד</small>
      </article>
      {isSigned && <Confetti />}
    </section>
  );
}
