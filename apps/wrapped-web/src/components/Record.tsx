import { useMemo, useRef } from 'react';
import { getDayIndex, getDaysInYear } from '../lib/calendar';
import { useFrame } from '../lib/hooks';
import type { Story } from '../types';

const SIZE = 720;
const CENTER = SIZE / 2;
const TURN = Math.PI * 2;

type Props = {
  readonly story: Story;
  // Days drawn so far, given the seconds since mount
  readonly getPlayedDays: (seconds: number) => number;
  readonly turnsPerSecond?: number; // without it the record follows the playhead
};

// A record with one groove line per day of the year. Workout days are the long, bright ones.
export function Record({ story, getPlayedDays, turnsPerSecond }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { year, workouts, trip } = story;
  const days = useMemo(() => {
    const workoutDays = new Set(workouts?.days.map((day) => getDayIndex(day, year)));
    const tripStart = trip ? getDayIndex(trip.startDate, year) : Infinity;
    const tripEnd = trip ? getDayIndex(trip.endDate, year) : -Infinity;
    return Array.from({ length: getDaysInYear(year) }, (_, i) => ({ isWorkout: workoutDays.has(i), isTrip: i >= tripStart && i <= tripEnd }));
  }, [year, workouts, trip]);

  useFrame((seconds) => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const played = getPlayedDays(seconds);
    const rotation = turnsPerSecond ? seconds * turnsPerSecond * TURN : (-played / days.length) * TURN;

    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.save();
    ctx.translate(CENTER, CENTER);
    ctx.fillStyle = '#0d0b0a';
    ctx.beginPath();
    ctx.arc(0, 0, CENTER - 2, 0, TURN);
    ctx.fill();
    ctx.strokeStyle = '#ffffff12';
    ctx.lineWidth = 1;
    for (let radius = 150; radius < CENTER - 10; radius += 9) {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, TURN);
      ctx.stroke();
    }

    ctx.rotate(rotation - Math.PI / 2);
    ctx.lineCap = 'round';
    days.forEach(({ isWorkout, isTrip }, i) => {
      if (i > played) return;
      const freshness = turnsPerSecond ? 0 : Math.max(0, 1 - (played - i) / 6);
      ctx.save();
      ctx.rotate((i / days.length) * TURN);
      ctx.strokeStyle = isTrip ? '#ff3b30' : '#ffffff40';
      ctx.lineWidth = isTrip ? 3.5 : 2;
      let [from, to] = isTrip ? [226, 262] : [238, 250];
      if (isWorkout) {
        ctx.strokeStyle = freshness > 0 ? '#ffffff' : '#ffc53d';
        ctx.lineWidth = 4 + freshness * 4;
        [from, to] = [170 - freshness * 10, 318 + freshness * 24];
      }
      ctx.beginPath();
      ctx.moveTo(from, 0);
      ctx.lineTo(to, 0);
      ctx.stroke();
      ctx.restore();
    });
    ctx.rotate(Math.PI / 2);

    ctx.fillStyle = '#ff4b1f';
    ctx.beginPath();
    ctx.arc(0, 0, 132, 0, TURN);
    ctx.fill();
    ctx.fillStyle = '#15110e';
    ctx.font = '900 76px "Rubik Variable"';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(year), 0, -56);
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, TURN);
    ctx.fill();
    ctx.restore();
  });

  return <canvas ref={canvas} className="record" width={SIZE} height={SIZE} aria-hidden="true" />;
}
