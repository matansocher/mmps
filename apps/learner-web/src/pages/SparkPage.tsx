import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigationType } from 'react-router-dom';
import { SparkQuestion } from '../components/spark/SparkQuestion';
import { SparkResults } from '../components/spark/SparkResults';
import { SparkSetup } from '../components/spark/SparkSetup';
import { celebrateLesson } from '../lib/celebrate';
import { advanceRound, answerRound, createRound, isFinished, isPassed, loadRound, loadSparkSettings, missedQuestions, saveRound, saveSparkSettings, sparkPool } from '../lib/spark';
import type { SparkRound, SparkSettings } from '../lib/spark';

export function SparkPage() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const [round, setRound] = useState<SparkRound | null>(() => {
    const stored = loadRound();
    // Coming from the home card starts over after a finished round; going back from a lesson shows its results again.
    const fromHome = navigationType === 'PUSH' && (location.state as { readonly fromHome?: boolean } | null)?.fromHome;
    return stored && isFinished(stored) && fromHome ? null : stored;
  });
  const finished = round !== null && isFinished(round);

  useEffect(() => {
    saveRound(round);
  }, [round]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [round?.index, round?.items]);

  function start(settings: SparkSettings) {
    saveSparkSettings(settings);
    setRound(createRound(sparkPool(new Set(settings.biteIds)), settings.count));
  }

  function newRound() {
    const settings = loadSparkSettings();
    if (settings) start(settings);
    else setRound(null);
  }

  function next(current: SparkRound) {
    const advanced = advanceRound(current);
    setRound(advanced);
    if (isFinished(advanced) && isPassed(advanced)) celebrateLesson();
  }

  return (
    <div>
      <div className="reader-top practice-top">
        <Link className="back-link" to="/">
          ← Back to Today
        </Link>
        {round && !finished ? (
          <button type="button" className="practice-history-link" onClick={() => setRound(null)}>
            Change topics
          </button>
        ) : null}
      </div>
      {round === null ? <SparkSetup onStart={start} /> : null}
      {round && !finished ? <SparkQuestion key={round.index} round={round} onAnswer={(optionIndex) => setRound(answerRound(round, optionIndex))} onNext={() => next(round)} /> : null}
      {round && finished ? (
        <SparkResults round={round} onRetryMissed={() => setRound(createRound(missedQuestions(round), 'all'))} onNewRound={newRound} onChangeTopics={() => setRound(null)} />
      ) : null}
    </div>
  );
}
