import { Link } from 'react-router-dom';
import { celebrateCorrect, feedbackWrong } from '../../lib/celebrate';
import { lessonTitle } from '../../lib/spark';
import type { SparkRound } from '../../lib/spark';

type SparkQuestionProps = {
  readonly round: SparkRound;
  readonly onAnswer: (optionIndex: number) => void;
  readonly onNext: () => void;
};

export function SparkQuestion({ round, onAnswer, onNext }: SparkQuestionProps) {
  const { question, optionOrder } = round.items[round.index];
  const selected: number | undefined = round.answers[round.index];
  const answered = selected !== undefined;
  const isCorrect = selected === question.answerIndex;

  function choose(optionIndex: number, target: HTMLElement) {
    onAnswer(optionIndex);
    if (optionIndex === question.answerIndex) celebrateCorrect(target);
    else feedbackWrong();
  }

  function optionClass(optionIndex: number): string {
    if (answered && optionIndex === question.answerIndex) return 'spark-option correct';
    if (answered && optionIndex === selected) return 'spark-option wrong';
    return 'spark-option';
  }

  return (
    <section className="journey-card" aria-labelledby="spark-question">
      <div className="quiz-progress">
        Question {round.index + 1} of {round.items.length} · {lessonTitle(question.biteId)}
      </div>
      <h1 id="spark-question" className="spark-question">
        {question.question}
      </h1>
      <div className="spark-options" role="group" aria-label="Answers">
        {optionOrder.map((optionIndex) => (
          <button key={optionIndex} type="button" className={optionClass(optionIndex)} disabled={answered} onClick={(event) => choose(optionIndex, event.currentTarget)}>
            {question.options[optionIndex]}
          </button>
        ))}
      </div>
      {answered ? (
        <>
          <div className={`spark-feedback ${isCorrect ? '' : 'miss'}`} role="status">
            <strong>{isCorrect ? 'You remembered it.' : 'Not quite.'}</strong> {question.explanation}
            <Link to={`/bite/${encodeURIComponent(question.biteId)}`} state={{ from: '/spark' }}>
              Open this lesson
            </Link>
          </div>
          <button type="button" className="btn primary block spark-next" onClick={onNext}>
            {round.index + 1 === round.items.length ? 'See results' : 'Next question'}
          </button>
        </>
      ) : null}
    </section>
  );
}
