import { useEffect } from 'react';
import { SplitFlap } from '../components/SplitFlap';
import { formatDate } from '../lib/calendar';
import { useCountUp, useTimeline } from '../lib/hooks';
import { soundtrack } from '../lib/soundtrack';
import { haptic } from '../lib/telegram';
import type { SceneProps } from './types';

const BOARD_WIDTH = 12;
const ROW_MS = 750;
const HIGHLIGHT_MS = 1100;

export function TripScene({ story, onDone }: SceneProps) {
  const { trip } = story;
  const stops = trip?.stops ?? [];
  const highlights = trip?.highlights ?? [];
  const sunriseAt = stops.length * ROW_MS + 2200;
  const phase = useTimeline([sunriseAt, ...highlights.map((_, i) => sunriseAt + 2200 + i * HIGHLIGHT_MS), sunriseAt + 2600 + highlights.length * HIGHLIGHT_MS]);
  const isSunUp = phase > 0;
  const nights = useCountUp(trip?.nights ?? 0, 1800, isSunUp);

  useEffect(() => {
    if (phase === 0) return;
    if (phase === highlights.length + 2) {
      onDone();
      return;
    }
    soundtrack.thud(phase === 1 ? 0.7 : 1.3);
    haptic(phase === 1 ? 'heavy' : 'light');
  }, [phase, highlights.length, onDone]);

  if (!trip) return null;

  return (
    <section className={isSunUp ? 'scene trip sun-up' : 'scene trip'}>
      <div className="sun" />
      <div className="board">
        <header dir="ltr">
          <span>DEPARTURES</span>
          <span>{formatDate(trip.startDate, { day: '2-digit', month: '2-digit' })}</span>
        </header>
        {stops.map((stop, i) => (
          <SplitFlap key={stop} text={stop} width={BOARD_WIDTH} delayMs={300 + i * ROW_MS} />
        ))}
      </div>
      {isSunUp && (
        <div className="arrival">
          <h2 className="slam">{trip.title}</h2>
          <p className="lead">
            {nights} לילות. {formatDate(trip.startDate)} עד {formatDate(trip.endDate)}
          </p>
          <ol>
            {highlights.slice(0, phase - 1).map(({ emoji, text }) => (
              <li key={text} className="stamp">
                <span>{emoji}</span>
                {text}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
