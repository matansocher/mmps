import { useMemo, useState } from 'react';
import { useProgress } from '../../hooks/useProgress';
import { BITES, GUIDES } from '../../lib/bites';
import { quizzesForBite } from '../../lib/quizzes';
import { DEFAULT_SPARK_COUNT, loadSparkSettings, roundSize, SPARK_COUNTS, sparkPool } from '../../lib/spark';
import type { SparkCount, SparkSettings } from '../../lib/spark';
import type { GuideId } from '../../lib/types';
import { AppIcon } from '../AppIcon';
import { LessonPicker } from '../practice/LessonPicker';

type SparkSetupProps = {
  readonly onStart: (settings: SparkSettings) => void;
};

const GUIDE_ORDER: ReadonlyArray<GuideId> = ['system-design', 'ai-engineering'];

const LESSONS = BITES.map((bite) => ({
  id: bite.id,
  guide: bite.guide,
  title: bite.title,
  isReference: bite.isReference,
  questionCount: quizzesForBite(bite.id).length,
  attempted: 0,
  averageScore: null,
})).filter((lesson) => lesson.questionCount > 0);

const PICKER_INFO = {
  guides: GUIDE_ORDER.map((id) => ({ id, ...GUIDES[id], questionCount: LESSONS.filter((l) => l.guide === id).reduce((sum, l) => sum + l.questionCount, 0) })),
  lessons: LESSONS,
};

function startNote(count: SparkCount, poolSize: number): string {
  if (poolSize === 0) return 'Choose at least one topic';
  if (count !== 'all' && poolSize < count) return `Only ${poolSize} questions available in this selection`;
  return `${roundSize(count, poolSize)} random questions out of ${poolSize}`;
}

export function SparkSetup({ onStart }: SparkSetupProps) {
  const { progress } = useProgress();
  const [saved] = useState(loadSparkSettings);
  const [count, setCount] = useState<SparkCount>(saved?.count ?? DEFAULT_SPARK_COUNT);
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(saved ? new Set(saved.biteIds) : null);

  const readIds = useMemo(() => new Set(LESSONS.filter((l) => progress.states[l.id]?.readAt).map((l) => l.id)), [progress]);
  // Until the learner touches the picker, follow the read lessons (they may still be arriving from the server).
  const selected = picked ?? readIds;
  const poolSize = useMemo(() => sparkPool(selected).length, [selected]);

  return (
    <div className="stagger">
      <header className="page-head practice-hero">
        <span className="practice-hero-icon" aria-hidden="true">
          <AppIcon name="brain" size={26} />
        </span>
        <h1>Memory Spark</h1>
        <p className="lead">Refresh your memory with random questions from the topics you choose.</p>
      </header>

      <h2 id="spark-count-title" className="spark-setup-title">
        How many questions?
      </h2>
      <div className="segmented" role="group" aria-labelledby="spark-count-title">
        {SPARK_COUNTS.map((option) => (
          <button key={option} type="button" aria-pressed={count === option} className={count === option ? 'active' : ''} onClick={() => setCount(option)}>
            {option === 'all' ? 'All' : option}
          </button>
        ))}
      </div>

      <h2 className="spark-setup-title">Which topics?</h2>
      <LessonPicker info={PICKER_INFO} selected={selected} readIds={readIds} onChange={setPicked} />

      <div className="practice-start spark-start">
        <button type="button" className="btn primary block" disabled={poolSize === 0} onClick={() => onStart({ count, biteIds: [...selected] })}>
          <AppIcon name="brain" size={18} /> Start
        </button>
        <span className="practice-start-note" role="status">
          {startNote(count, poolSize)}
        </span>
      </div>
    </div>
  );
}
