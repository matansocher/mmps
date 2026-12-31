import { useEffect } from 'react';
import { Cat } from '../components/Cat';
import { useRounds } from '../lib/hooks';
import { getOptionClass, playAnswer } from '../lib/quiz';
import { soundtrack } from '../lib/soundtrack';
import type { SceneProps } from './types';

const REPLY_MS = 2600;

// `seconds` is the length of the meow. 0 is a silent stare, which is worse.
const MEOWS = [
  { line: 'מיאו.', seconds: 0.45, options: ['בוקר טוב', 'התגעגעתי', 'אוכל'], answer: 'אוכל', reply: 'אוכל. כשלא בטוחים, תמיד אוכל.' },
  { line: 'מיאאאאאאו!', seconds: 1.3, options: ['אוכל, אבל דחוף', 'איזה יופי של שיר', 'אכלתי, תודה'], answer: 'אוכל, אבל דחוף', reply: 'אותו אוכל. רק שעברו ארבע דקות.' },
  { line: '…', seconds: 0, options: ['הוא רואה רוח רפאים', 'הוא שבר משהו', 'הוא גאה בכם'], answer: 'הוא שבר משהו', reply: 'הוא שבר משהו. אל תחפשו, זה ימצא אתכם.' },
];

export function MeowScene({ story, onDone }: SceneProps) {
  const { round, picked, answers, pick, isOver } = useRounds(MEOWS.length, REPLY_MS, onDone);
  const { line, seconds, options, answer, reply } = MEOWS[Math.min(round, MEOWS.length - 1)];
  const score = answers.filter((given, i) => given === MEOWS[i].answer).length;

  useEffect(() => {
    if (!isOver && seconds) soundtrack.meow(seconds);
  }, [round, isOver, seconds]);

  return (
    <section className="scene meow">
      <h2>{isOver ? `${score} מתוך ${MEOWS.length}` : `מה ${story.extras.cast?.pet} אמר?`}</h2>
      <div className="speaker">
        <p key={round} className="balloon slam">
          {isOver ? 'מיאו.' : line}
        </p>
        <Cat />
      </div>
      {isOver ? (
        <p className="lead">{score === MEOWS.length ? 'חתולית ברמת שפת אם. ברכות, ותביאו אוכל.' : 'עדיין מבטא של תיירים. רמז לפעם הבאה: אוכל.'}</p>
      ) : (
        <>
          <div className="answers">
            {options.map((option) => (
              <button
                key={option}
                type="button"
                className={getOptionClass(option, answer, picked)}
                disabled={picked !== null}
                onClick={() => {
                  playAnswer(option === answer);
                  pick(option);
                }}
              >
                {option}
              </button>
            ))}
          </div>
          <p className="reply">{picked && reply}</p>
        </>
      )}
    </section>
  );
}
