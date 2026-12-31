import { Cat } from '../components/Cat';
import { useRounds } from '../lib/hooks';
import { soundtrack } from '../lib/soundtrack';
import { haptic } from '../lib/telegram';
import type { SceneProps } from './types';

const REPLY_MS = 2800;

// There is no right answer. The judge has an opinion about every one of them.
const CASES = [
  { text: 'מי משתלט על השמיכה?', me: 'הטענה נדחית. השמיכה שלי.', partner: 'אין ראיות. וגם, השמיכה שלי.' },
  { text: 'מי אומר ״רק עוד פרק אחד״?', me: 'אשם. העונש: עוד פרק אחד.', partner: 'זוכתה. הפרק באמת היה טוב.' },
  { text: 'מי נרדם ראשון בסרט?', me: 'הנאשם ישן ברגע זה ממש.', partner: 'היא לא נרדמה. היא הקשיבה בעיניים עצומות.' },
  { text: 'ומי מנהל את הבית?', me: 'צחוק באולם. סדר! סדר!', partner: 'קרוב מאוד. אבל לא.' },
];

export function CourtScene({ story, onDone }: SceneProps) {
  const { cast } = story.extras;
  const { round, picked, pick, isOver } = useRounds(CASES.length, REPLY_MS, onDone);
  if (!cast) return null;

  const choose = (who: 'me' | 'partner') => {
    soundtrack.gavel();
    haptic('heavy');
    pick(who);
  };
  const { text, me, partner } = CASES[Math.min(round, CASES.length - 1)];
  const ruling = picked === 'me' ? me : partner;

  return (
    <section className="scene court">
      <p className="lead">בית המשפט של {cast.pet}. השופט כבר בחליפה.</p>
      <div className="bench">
        <Cat />
      </div>
      {isOver ? (
        <>
          <h2 className="slam">
            פסק הדין: {cast.pet} מנהל את הבית
          </h2>
          <p className="lead">
            {cast.me} ו־{cast.partner} ימשיכו בתפקידם כצוות.
          </p>
        </>
      ) : (
        <>
          <h2 key={round} className="rise">
            {text}
          </h2>
          {picked ? (
            <p className="ruling slam">{ruling}</p>
          ) : (
            <div className="suspects">
              <button type="button" onClick={() => choose('me')}>
                {cast.me}
              </button>
              <button type="button" onClick={() => choose('partner')}>
                {cast.partner}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
