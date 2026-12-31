export type WrappedWorkouts = {
  readonly days: readonly string[]; // Format: "YYYY-MM-DD", unique and sorted
  readonly previousYearDays: number;
  readonly longestStreak: number;
  readonly favoriteHour: number;
  readonly favoriteWeekday: number; // 0 = Sunday
};

export type WrappedTripRoute = {
  readonly stops: readonly string[]; // cities of the way there, starting at home
  readonly destination: string;
  readonly startDate: string; // Format: "YYYY-MM-DD"
  readonly endDate: string; // Format: "YYYY-MM-DD"
  readonly nights: number;
};

export type WrappedHighlight = {
  readonly emoji: string;
  readonly text: string;
};

export type WrappedTrip = WrappedTripRoute & {
  readonly title: string;
  readonly highlights: readonly WrappedHighlight[];
};

export type WrappedCountryOption = {
  readonly name: string;
  readonly shape: string; // SVG path inside a 100x100 box
};

export type WrappedNemesis = {
  readonly name: string;
  readonly emoji: string;
  readonly asked: number;
  readonly wrong: number;
  readonly totalAnswered: number;
  readonly accuracyPercent: number;
  readonly options: readonly WrappedCountryOption[];
};

export type WrappedCraving = {
  readonly restaurant: string;
  readonly alerts: number;
  readonly opened: number;
  readonly busiestDay: string; // Format: "YYYY-MM-DD"
  readonly busiestDayAlerts: number;
};

export type WrappedReminders = {
  readonly total: number;
  readonly completed: number;
  readonly talks: number;
  readonly farthest: { readonly message: string; readonly dueDate: string; readonly times: number } | null;
};

export type WrappedStats = {
  readonly year: number;
  readonly workouts: WrappedWorkouts | null;
  readonly trip: WrappedTripRoute | null;
  readonly nemesis: WrappedNemesis | null;
  readonly craving: WrappedCraving | null;
  readonly reminders: WrappedReminders | null;
};

export type WrappedCopy = {
  readonly tripTitle: string;
  readonly tripHighlights: readonly WrappedHighlight[];
  readonly character: { readonly emoji: string; readonly title: string; readonly description: string };
  readonly headline: string;
  readonly briefs: readonly string[];
};

// Things no bot recorded, added by hand to the WrappedExtras collection. Every part is optional.
export type WrappedExtras = {
  readonly nickname?: string;
  readonly cast?: { readonly me: string; readonly partner: string; readonly pet: string }; // turns on the scenes for two
  readonly award?: readonly string[]; // why the partner gets the award of the year
  readonly facts?: readonly string[]; // material for the jokes, never sent to the app
  readonly petDiary?: {
    readonly title: string;
    readonly entries: ReadonlyArray<{ readonly day: number; readonly text: string }>;
  };
  readonly whiteboard?: {
    readonly title: string;
    readonly designs: ReadonlyArray<{ readonly name: string; readonly steps: readonly string[] }>;
    readonly punchline: string;
  };
};

export type WrappedExtrasDocument = WrappedExtras & {
  readonly _id: string; // Format: "chatId:year"
};

export type WrappedStory = Omit<WrappedStats, 'trip'> & Pick<WrappedCopy, 'character' | 'headline' | 'briefs'> & { readonly trip: WrappedTrip | null; readonly extras: Omit<WrappedExtras, 'facts'> };

export type WrappedDocument = {
  readonly _id: string; // Format: "chatId:year"
  readonly story: WrappedStory;
  readonly createdAt: Date;
};
