import { useEffect } from 'react';
import { Confetti } from '../components/Confetti';
import { Record } from '../components/Record';
import { getDaysInYear } from '../lib/calendar';
import { soundtrack } from '../lib/soundtrack';
import type { SceneProps } from './types';

type Props = Pick<SceneProps, 'story'> & { readonly onReplay: () => void };

export function Finale({ story, onReplay }: Props) {
  const { year, workouts, trip, reminders, nemesis } = story;
  useEffect(() => soundtrack.crash(), []);

  const numbers = [
    { value: workouts?.days.length, label: 'אימונים' },
    { value: trip?.nights, label: `לילות ב${trip?.title}` },
    { value: reminders?.completed, label: 'משימות' },
    { value: nemesis && `${nemesis.accuracyPercent}%`, label: 'גאוגרפיה' },
  ].filter(({ value }) => value);

  return (
    <section className="scene finale">
      <article className="paper">
        <header>
          <h2>השנה שלך</h2>
          <p>
            <span>31 בדצמבר {year}</span>
            <span>גיליון יחיד</span>
          </p>
        </header>
        <h3>{story.headline}</h3>
        <div className="photo">
          <Record story={story} getPlayedDays={() => getDaysInYear(year)} turnsPerSecond={0.12} />
          <small>{workouts ? 'מתנגן עכשיו: כל האימונים שלך, לפי הסדר' : 'השנה, בתקליט אחד'}</small>
        </div>
        <ul className="briefs">
          {story.briefs.map((brief) => (
            <li key={brief}>{brief}</li>
          ))}
          {story.extras.cast && <li>{story.extras.cast.pet} סירב להגיב לכתבה.</li>}
        </ul>
        <dl>
          {numbers.map(({ value, label }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </article>
      <button type="button" className="replay" onClick={onReplay}>
        להקרנה חוזרת
      </button>
      <Confetti />
    </section>
  );
}
