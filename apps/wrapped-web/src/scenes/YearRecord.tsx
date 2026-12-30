import { useEffect, useRef, useState } from 'react';
import { Record } from '../components/Record';
import { getDayIndex, getDaysInYear, getMonthName, getWeekdayName } from '../lib/calendar';
import { useFrame, useTimeline } from '../lib/hooks';
import { soundtrack } from '../lib/soundtrack';
import { haptic } from '../lib/telegram';
import type { SceneProps } from './types';

const INTRO_SECONDS = 1.6;
const DAYS_PER_SECOND = 27;

export function YearRecord({ story, onDone }: SceneProps) {
  const { year, workouts, trip } = story;
  const totalDays = getDaysInYear(year);
  const getPlayedDays = (seconds: number) => Math.min(totalDays, (seconds - INTRO_SECONDS) * DAYS_PER_SECOND);
  const [day, setDay] = useState(0);
  const lastPlayed = useRef(-1);
  const isOver = useTimeline([(INTRO_SECONDS + totalDays / DAYS_PER_SECOND) * 1000 + 300]) > 0;

  useFrame((seconds) => {
    const played = Math.floor(getPlayedDays(seconds));
    if (played <= lastPlayed.current || played >= totalDays) return;
    for (let i = lastPlayed.current + 1; i <= played; i++) soundtrack.playDay(i);
    lastPlayed.current = played;
    setDay(played);
  });

  useEffect(() => {
    if (!isOver) return;
    haptic('medium');
    onDone();
  }, [isOver, onDone]);

  if (!workouts) return null;
  const isSilentTrip = trip && day > getDayIndex(trip.startDate, year) + 6 && day <= getDayIndex(trip.endDate, year);
  const caption = isSilentTrip ? 'רגע. למה נהיה שקט?' : getMonthName(day, year);

  return (
    <section className="scene year-record">
      <h2>{isOver ? 'זה הפסקול שלך. אתה הלחנת.' : 'ככה נשמעת השנה שלך'}</h2>
      <div className="turntable">
        <Record story={story} getPlayedDays={getPlayedDays} />
        <i className="needle" />
      </div>
      {isOver ? (
        <ul className="facts rise">
          <li>
            <b>{workouts.longestStreak}</b> ימים ברצף, השיא שלך
          </li>
          <li>
            <b dir="ltr">{String(workouts.favoriteHour).padStart(2, '0')}:00</b> השעה הקבועה
          </li>
          <li>
            <b>{getWeekdayName(workouts.favoriteWeekday)}</b> היום החזק
          </li>
        </ul>
      ) : (
        <div className="now-playing">
          <p className={isSilentTrip ? 'lead alarm' : 'lead'}>{caption}</p>
          <p>כל אימון הוא צליל. כל יום ברצף מטפס גבוה יותר.</p>
        </div>
      )}
    </section>
  );
}
