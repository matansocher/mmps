import { useEffect, useMemo } from 'react';
import { formatDate } from '../lib/calendar';
import { useTimeline } from '../lib/hooks';
import { soundtrack } from '../lib/soundtrack';
import { haptic } from '../lib/telegram';
import type { SceneProps } from './types';

const FOODS: ReadonlyArray<readonly [RegExp, string]> = [
  [/burger|המבורגר|בורגר/i, '🍔'],
  [/pizza|פיצ/i, '🍕'],
  [/sushi|סושי/i, '🍣'],
  [/humm?us|חומוס/i, '🧆'],
  [/taco|mexic|טאקו/i, '🌮'],
  [/ramen|noodle|nam|thai|ראמן|תאי/i, '🍜'],
];
const FIRST_DROP_MS = 1500;
const DROP_MS = 420;
const MAX_TOWER = 14;

export function CravingScene({ story, onDone }: SceneProps) {
  const { craving } = story;
  const alerts = craving?.alerts ?? 0;
  const height = Math.min(alerts, MAX_TOWER);
  const emoji = FOODS.find(([pattern]) => pattern.test(craving?.restaurant ?? ''))?.[1] ?? '🍽️';
  const landed = Array.from({ length: height }, (_, i) => FIRST_DROP_MS + i * DROP_MS);
  const revealAt = FIRST_DROP_MS + height * DROP_MS + 900;
  const phase = useTimeline([...landed, revealAt, revealAt + 1500]);
  const isRevealed = phase > height;
  const tilts = useMemo(() => Array.from({ length: height }, () => Math.random() * 14 - 7), [height]);

  useEffect(() => {
    if (phase === 0) return;
    if (phase <= height) {
      soundtrack.thud(0.8 + phase * 0.12);
      haptic('light');
    } else if (phase === height + 1) {
      if (craving?.opened) soundtrack.win();
      else soundtrack.lose();
      haptic('heavy');
    } else {
      onDone();
    }
  }, [phase, height, craving?.opened, onDone]);

  if (!craving) return null;
  const hasFallen = isRevealed && craving.opened === 0;

  return (
    <section className="scene craving">
      <h2>{craving.restaurant.split('|')[0].trim()}</h2>
      <p className="lead">
        ביקשת התראה כשייפתח <b>{Math.min(phase, height) === height ? alerts : phase}</b> פעמים
      </p>
      <div className={hasFallen ? 'tower fallen' : 'tower'} aria-hidden="true">
        {tilts.slice(0, phase).map((tilt, i) => (
          <span key={i} style={{ '--i': i, '--tilt': `${tilt}deg`, '--size': `min(20cqw, ${62 / (height * 0.62 + 1)}cqh)` } as React.CSSProperties}>
            {emoji}
          </span>
        ))}
      </div>
      {isRevealed && (
        <div className="receipt slam">
          <p>
            <span>התראות שהגיעו</span>
            <b>{craving.opened}</b>
          </p>
          {craving.busiestDayAlerts > 1 && (
            <p>
              <span>ניסיונות ב־{formatDate(craving.busiestDay)} לבד</span>
              <b>{craving.busiestDayAlerts}</b>
            </p>
          )}
          {craving.opened === 0 && <p className="total">זאת לא מסעדה, זאת אהבה נכזבת.</p>}
        </div>
      )}
    </section>
  );
}
