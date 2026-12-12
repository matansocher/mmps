import { getDateString } from './get-date-string';

type StreakReturnType = {
  readonly currentStreak: number;
  readonly longestStreak: number;
};

type GameLog = {
  readonly selected: string;
  readonly correct: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

// Numbers calendar days in DEFAULT_TIMEZONE, so consecutive days always differ by exactly 1.
function getDayNumber(date: Date): number {
  return Date.parse(`${getDateString(date)}T00:00:00Z`) / DAY_MS;
}

export function getStreak(dates: Date[]): number {
  return calculateStreak(dates).currentStreak;
}

export function getLongestStreak(dates: Date[]): number {
  return calculateStreak(dates).longestStreak;
}

function calculateStreak(dates: Date[]): StreakReturnType {
  if (dates.length === 0) return { currentStreak: 0, longestStreak: 0 };

  const days = [...new Set(dates.map(getDayNumber))].sort((a, b) => a - b);

  let longestStreak = 1;
  let streak = 1;
  for (let i = 1; i < days.length; i++) {
    streak = days[i] - days[i - 1] === 1 ? streak + 1 : 1;
    longestStreak = Math.max(longestStreak, streak);
  }

  // The streak is still active if its last day was today or yesterday
  const daysSinceLast = getDayNumber(new Date()) - days[days.length - 1];
  return { currentStreak: daysSinceLast <= 1 ? streak : 0, longestStreak };
}

export function getStreakOfCorrectAnswers(entries: GameLog[]): StreakReturnType {
  let currentStreak = 0;
  let longestStreak = 0;
  let tempStreak = 0;

  for (let i = 0; i < entries.length; i++) {
    if (entries[i].selected === entries[i].correct) {
      tempStreak++;
      longestStreak = Math.max(longestStreak, tempStreak);
    } else {
      tempStreak = 0;
    }
  }

  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].selected === entries[i].correct) {
      currentStreak++;
    } else {
      break;
    }
  }

  return { currentStreak, longestStreak };
}
