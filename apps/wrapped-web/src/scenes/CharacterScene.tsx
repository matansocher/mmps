import { useState } from 'react';
import { Confetti } from '../components/Confetti';
import { soundtrack } from '../lib/soundtrack';
import { haptic } from '../lib/telegram';
import type { SceneProps } from './types';

export function CharacterScene({ story, onDone }: SceneProps) {
  const [isFlipped, setIsFlipped] = useState(false);
  const { character, year } = story;

  const flip = () => {
    if (isFlipped) return;
    setIsFlipped(true);
    soundtrack.setScene('finale');
    soundtrack.win();
    haptic('heavy');
    onDone();
  };

  return (
    <section className="scene character">
      <h2>{isFlipped ? `ב־${year} היית` : 'אז מי היית השנה?'}</h2>
      <button type="button" className={isFlipped ? 'card flipped' : 'card'} onClick={flip} aria-label="לחשוף את הדמות">
        <span className="back">
          <b>?</b>
          <small>הקש כדי להפוך</small>
        </span>
        <span className="front">
          <i>{character.emoji}</i>
          <strong>{character.title}</strong>
          <span>{character.description}</span>
        </span>
      </button>
      {isFlipped && <Confetti />}
    </section>
  );
}
