import { Link } from 'react-router-dom';
import { correctCount, isPassed, lessonTitle, missedQuestions } from '../../lib/spark';
import type { SparkRound } from '../../lib/spark';
import { AppIcon } from '../AppIcon';

type SparkResultsProps = {
  readonly round: SparkRound;
  readonly onRetryMissed: () => void;
  readonly onNewRound: () => void;
  readonly onChangeTopics: () => void;
};

function resultMessage(passed: boolean, missedCount: number): string {
  if (missedCount === 0) return 'Perfect recall!';
  return passed ? 'Nice, most of it stuck.' : 'Good practice. The lessons below are worth another look.';
}

export function SparkResults({ round, onRetryMissed, onNewRound, onChangeTopics }: SparkResultsProps) {
  const missed = missedQuestions(round);
  const passed = isPassed(round);

  return (
    <div>
      <section className="quiz-q quiz-result" aria-labelledby="spark-results-title">
        <div className={`quiz-result-icon ${passed ? 'passed reward-pop' : ''}`}>
          <AppIcon name={passed ? 'target' : 'book'} />
        </div>
        <h1 id="spark-results-title" className="score">
          {correctCount(round)}/{round.items.length}
        </h1>
        <p>{resultMessage(passed, missed.length)}</p>
        <div className="quiz-result-actions">
          <button type="button" className="btn primary" onClick={onNewRound}>
            New round
          </button>
          {missed.length > 0 ? (
            <button type="button" className="btn subtle" onClick={onRetryMissed}>
              Retry missed ({missed.length})
            </button>
          ) : null}
          <button type="button" className="btn subtle" onClick={onChangeTopics}>
            Change topics
          </button>
        </div>
      </section>

      {missed.length > 0 ? (
        <section aria-labelledby="spark-missed-title">
          <h2 id="spark-missed-title" className="spark-setup-title">
            Questions you missed
          </h2>
          <ul className="spark-missed">
            {missed.map((question) => (
              <li key={question.question} className="journey-card">
                <p className="spark-question">{question.question}</p>
                <p className="spark-missed-answer">
                  <AppIcon name="check" size={16} /> {question.options[question.answerIndex]}
                </p>
                <Link to={`/bite/${encodeURIComponent(question.biteId)}`} state={{ from: '/spark' }}>
                  {lessonTitle(question.biteId)} →
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
