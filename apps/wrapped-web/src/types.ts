// Mirrors WrappedStory in src/features/chatbot/wrapped/types.ts
export type Workouts = {
  readonly days: readonly string[];
  readonly previousYearDays: number;
  readonly longestStreak: number;
  readonly favoriteHour: number;
  readonly favoriteWeekday: number;
};

export type Trip = {
  readonly stops: readonly string[];
  readonly destination: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly nights: number;
  readonly title: string;
  readonly highlights: ReadonlyArray<{ readonly emoji: string; readonly text: string }>;
};

export type Nemesis = {
  readonly name: string;
  readonly emoji: string;
  readonly asked: number;
  readonly wrong: number;
  readonly totalAnswered: number;
  readonly accuracyPercent: number;
  readonly options: ReadonlyArray<{ readonly name: string; readonly shape: string }>;
};

export type Craving = {
  readonly restaurant: string;
  readonly alerts: number;
  readonly opened: number;
  readonly busiestDay: string;
  readonly busiestDayAlerts: number;
};

export type Reminders = {
  readonly total: number;
  readonly completed: number;
  readonly talks: number;
  readonly farthest: { readonly message: string; readonly dueDate: string; readonly times: number } | null;
};

export type PetDiary = {
  readonly title: string;
  readonly entries: ReadonlyArray<{ readonly day: number; readonly text: string }>;
};

export type Whiteboard = {
  readonly title: string;
  readonly designs: ReadonlyArray<{ readonly name: string; readonly steps: readonly string[] }>;
  readonly punchline: string;
};

export type Cast = {
  readonly me: string;
  readonly partner: string;
  readonly pet: string;
};

export type Story = {
  readonly year: number;
  readonly workouts: Workouts | null;
  readonly trip: Trip | null;
  readonly nemesis: Nemesis | null;
  readonly craving: Craving | null;
  readonly reminders: Reminders | null;
  readonly character: { readonly emoji: string; readonly title: string; readonly description: string };
  readonly headline: string;
  readonly briefs: readonly string[];
  readonly extras: {
    readonly nickname?: string;
    readonly cast?: Cast;
    readonly award?: readonly string[];
    readonly petDiary?: PetDiary;
    readonly whiteboard?: Whiteboard;
  };
};
