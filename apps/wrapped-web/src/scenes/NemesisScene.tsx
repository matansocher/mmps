import { useState } from 'react';
import { Confetti } from '../components/Confetti';
import { soundtrack } from '../lib/soundtrack';
import { haptic } from '../lib/telegram';
import type { SceneProps } from './types';

export function NemesisScene({ story, onDone }: SceneProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const { nemesis } = story;
  if (!nemesis) return null;

  const isWin = picked === nemesis.name;
  const pick = (name: string) => {
    setPicked(name);
    haptic('heavy');
    if (name === nemesis.name) soundtrack.win();
    else soundtrack.lose();
    onDone();
  };
  const getQuestion = () => {
    if (!picked) return `הזדמנות אחרונה לנקמה. איפה ${nemesis.name}?`;
    return isWin ? 'סוף סוף! הנקמה הושלמה.' : `${nemesis.wrong + 1} מתוך ${nemesis.asked + 1}. היא פשוט טובה ממך.`;
  };
  const getOptionClass = (name: string) => {
    if (!picked) return 'option';
    if (name === nemesis.name) return 'option right';
    return name === picked ? 'option wrong' : 'option faded';
  };

  return (
    <section className="scene nemesis">
      <p className="lead">
        {nemesis.totalAnswered.toLocaleString('he-IL')} שאלות בגאוגרפיה, {nemesis.accuracyPercent}% הצלחה. ואז יש את הבוס הסופי.
      </p>
      <div className={isWin ? 'boss beaten' : 'boss'}>
        <span className="flag">{nemesis.emoji}</span>
        <h2>{nemesis.name}</h2>
        <div className="health">
          <i style={{ width: isWin ? 0 : `${(nemesis.wrong / nemesis.asked) * 100}%` }} />
        </div>
        <p>
          ניצחה אותך {nemesis.wrong} מתוך {nemesis.asked}
        </p>
      </div>
      <h3>{getQuestion()}</h3>
      <div className="options">
        {nemesis.options.map(({ name, shape }) => (
          <button key={name} type="button" className={getOptionClass(name)} disabled={picked !== null} onClick={() => pick(name)}>
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <path d={shape} />
            </svg>
            <span>{picked ? name : '?'}</span>
          </button>
        ))}
      </div>
      {isWin && <Confetti />}
    </section>
  );
}
