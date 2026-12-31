import type { Story } from '../types';
import { getTrivia } from './trivia';

const month = (value: string, count: number) => Array.from({ length: count }, (_, i) => `2026-${value}-${String(i + 1).padStart(2, '0')}`);

const STORY: Story = {
  year: 2026,
  workouts: { days: [...month('02', 5), ...month('03', 9), ...month('06', 2)], previousYearDays: 0, longestStreak: 9, favoriteHour: 19, favoriteWeekday: 1 },
  trip: null,
  nemesis: { name: 'א', emoji: '🏳️', asked: 4, wrong: 3, totalAnswered: 50, accuracyPercent: 80, options: [] },
  craving: null,
  reminders: { total: 100, completed: 90, talks: 5, farthest: null },
  character: { emoji: '🦸', title: '', description: '' },
  headline: '',
  briefs: [],
  extras: {},
};

describe('getTrivia()', () => {
  test('should ask about the real numbers and offer the answer once', () => {
    const questions = getTrivia(STORY, 'Dana');
    expect(questions.map(({ options }) => options)).toEqual([
      ['פברואר', 'מרץ', 'יוני'],
      ['9:00', '19:00', '23:00'],
      ['35', '70', '100'],
      ['55%', '80%', '91%'],
    ]);
    expect(questions.map(({ answer }) => answer)).toEqual(['מרץ', '19:00', '100', '80%']);
  });

  test('should skip questions without data or with two equal options', () => {
    expect(getTrivia({ ...STORY, workouts: null, reminders: null, nemesis: { ...STORY.nemesis!, accuracyPercent: 100 } }, 'Dana')).toEqual([]);
  });
});
