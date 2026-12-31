import type { Story } from '../types';
import { getDayIndex, getMonthName } from './calendar';

export type Question = {
  readonly text: string;
  readonly options: readonly string[];
  readonly answer: string;
  readonly reply: string;
};

const HOURS_IN_DAY = 24;

function getMonthQuestion({ workouts, year }: Story, name: string): Question | null {
  const counts = new Map<string, number>();
  for (const day of workouts?.days ?? []) counts.set(day.slice(0, 7), (counts.get(day.slice(0, 7)) ?? 0) + 1);
  const ranked = [...counts].sort(([, a], [, b]) => b - a);
  const others = ranked.filter(([, count]) => count < ranked[0][1]);
  if (others.length < 2) return null;
  const toName = (month: string) => getMonthName(getDayIndex(`${month}-01`, year), year);
  const [best, count] = ranked[0];
  return {
    text: `באיזה חודש ${name} התאמן הכי הרבה?`,
    options: [best, others[0][0], others[others.length - 1][0]].sort().map(toName),
    answer: toName(best),
    reply: `${count} ימי אימון ב${toName(best)}. ב${toName(others[others.length - 1][0])} הספה ניצחה.`,
  };
}

function getHourQuestion({ workouts }: Story, name: string): Question | null {
  if (!workouts) return null;
  const { favoriteHour } = workouts;
  const toTime = (hour: number) => `${hour}:00`;
  return {
    text: `השעה ${name} נעלם. לאימון, כן? באיזו שעה זה קורה בדרך כלל?`,
    options: [favoriteHour, (favoriteHour + 14) % HOURS_IN_DAY, (favoriteHour + 4) % HOURS_IN_DAY].sort((a, b) => a - b).map(toTime),
    answer: toTime(favoriteHour),
    reply: `${toTime(favoriteHour)}. אפשר לכוון לפיו שעון.`,
  };
}

function getRemindersQuestion({ reminders }: Story, name: string): Question | null {
  if (!reminders) return null;
  const { total } = reminders;
  return {
    text: `כמה פעמים השנה ${name} ביקש מבוט לזכור במקומו?`,
    options: [Math.round(total * 0.35), Math.round(total * 0.7), total].map(String),
    answer: String(total),
    reply: `${total}. הבוט ביקש העלאה.`,
  };
}

function getGeographyQuestion({ nemesis }: Story, name: string): Question | null {
  if (!nemesis) return null;
  const { accuracyPercent } = nemesis;
  return {
    text: `${name} טוען שהוא אלוף בגאוגרפיה. בכמה אחוז מהשאלות הוא באמת צדק?`,
    options: [Math.max(1, accuracyPercent - 25), accuracyPercent, Math.min(100, accuracyPercent + 11)].map((percent) => `${percent}%`),
    answer: `${accuracyPercent}%`,
    reply: `${accuracyPercent}%. ועל השאר הוא עדיין מתווכח.`,
  };
}

// Only real numbers of the year, so there is a right answer to fight about.
export function getTrivia(story: Story, name: string): Question[] {
  return [getMonthQuestion, getHourQuestion, getRemindersQuestion, getGeographyQuestion].flatMap((getQuestion) => {
    const question = getQuestion(story, name);
    return question && new Set(question.options).size === question.options.length ? [question] : [];
  });
}
