import { useEffect } from 'react';
import { formatDate } from '../lib/calendar';
import { useCountUp, useTimeline } from '../lib/hooks';
import { soundtrack } from '../lib/soundtrack';
import { haptic } from '../lib/telegram';
import type { SceneProps } from './types';

const BUBBLES = ['תזכיר לי', 'תזכיר לי מחר', 'תזכיר לי בערב', 'עוד שעה', 'ושוב', 'תזכיר לי גם', 'אל תשכח', 'רק עוד אחת', 'תזכיר לי'];

export function RemindersScene({ story, onDone }: SceneProps) {
  const { reminders, year } = story;
  const phase = useTimeline([...BUBBLES.map((_, i) => 400 + i * 260), 3400, 5400, 7600]);
  const summaryPhase = phase - BUBBLES.length;
  const total = useCountUp(reminders?.total ?? 0, 2800);

  useEffect(() => {
    if (phase === 0) return;
    if (summaryPhase <= 0) soundtrack.ping();
    else soundtrack.thud();
    haptic('light');
    if (summaryPhase === 3) onDone();
  }, [phase, summaryPhase, onDone]);

  if (!reminders) return null;
  const { farthest } = reminders;

  return (
    <section className="scene reminders">
      <h2>
        <span className="giant">{total}</span>
        פעמים אמרת לי
      </h2>
      {summaryPhase <= 0 ? (
        <div className="bubbles">
          {BUBBLES.slice(0, phase).map((bubble, i) => (
            <span key={i} style={{ '--i': i } as React.CSSProperties}>
              {bubble}
            </span>
          ))}
        </div>
      ) : (
        <div className="notes">
          <p className="note rise">
            <b>{reminders.completed}</b> כבר מאחוריך. הזיכרון שלך מצוין, הוא פשוט יושב אצלי.
          </p>
          {summaryPhase >= 2 && (
            <p className="note rise">
              <b>{reminders.talks}</b> מהן היו בעצם ״לדבר עם מישהו״.
            </p>
          )}
          {summaryPhase >= 3 && farthest && (
            <div className="note future rise">
              <small>התזכורת הכי רחוקה שקבעת</small>
              <strong>{farthest.message}</strong>
              <span>{formatDate(farthest.dueDate, { day: 'numeric', month: 'long', year: 'numeric' })}</span>
              {farthest.times > 1 && (
                <em>
                  קבעת {farthest.times} כאלה. {year + 1} מסודרת.
                </em>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
