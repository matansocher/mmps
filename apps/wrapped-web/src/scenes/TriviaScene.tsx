import { useMemo } from 'react';
import { Confetti } from '../components/Confetti';
import { useRounds } from '../lib/hooks';
import { getTrivia } from '../lib/trivia';
import { getOptionClass, playAnswer } from '../lib/quiz';
import type { SceneProps } from './types';

const REPLY_MS = 2600;

function getSummary(score: number, total: number): string {
  if (score === total) return 'מושלם. קצת מלחיץ, אבל מושלם.';
  if (score >= total / 2) return 'לא רע. יש על מה לדבר בארוחה.';
  return 'נעים מאוד, כדאי שתכירו.';
}

export function TriviaScene({ story, onDone }: SceneProps) {
  const { cast } = story.extras;
  const questions = useMemo(() => getTrivia(story, cast?.me ?? ''), [story, cast]);
  const { round, picked, answers, pick, isOver } = useRounds(questions.length, REPLY_MS, onDone);
  if (!cast) return null;

  const score = answers.filter((answer, i) => answer === questions[i].answer).length;
  if (isOver) {
    return (
      <section className="scene trivia">
        <h2>{cast.partner} צדקה</h2>
        <p className="giant slam" dir="ltr">
          {score}/{questions.length}
        </p>
        <p className="lead">{getSummary(score, questions.length)}</p>
        {score === questions.length && <Confetti />}
      </section>
    );
  }

  const { text, options, answer, reply } = questions[round];
  return (
    <section className="scene trivia">
      <p className="lead">
        {cast.partner}, הטלפון אלייך. כמה את מכירה את {cast.me}?
      </p>
      <h2 key={round} className="rise">
        {text}
      </h2>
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
    </section>
  );
}
