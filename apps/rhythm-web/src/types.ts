export const LEVELS = ['Easy', 'Medium', 'Hard', 'Expert'] as const;
export type Level = (typeof LEVELS)[number];
export type Note = { readonly time: number; readonly lanes: number[]; readonly duration: number; readonly midi?: number[] };
type Charts = Record<Level, Note[]>;
export type Analysis = { readonly beats: number[]; readonly charts: Charts; readonly drums: Charts; readonly piano: Charts | null; readonly pianoLike: boolean; readonly bpm: number };
export const INSTRUMENTS = ['Drums', 'Guitar', 'Piano'] as const;
export type Instrument = (typeof INSTRUMENTS)[number];
export const BEST_FIELD = { Drums: 'drumBest', Guitar: 'best', Piano: 'pianoBest' } as const;
export const KIT = ['Kick', 'Snare', 'Hi-hat', 'Tom', 'Crash'];
export type Song = {
  readonly _id: string;
  readonly title: string;
  readonly seconds: number;
  readonly bpm: number;
  readonly counts: Record<Level, number>;
  readonly drumCounts: Record<Level, number>;
  readonly pianoCounts: Record<Level, number> | null;
  readonly pianoLike: boolean;
  readonly pianoBest: Partial<Record<Level, number>>;
  readonly drumBest: Partial<Record<Level, number>>;
  readonly best: Partial<Record<Level, number>>;
};
export type Settings = {
  readonly keys: string[];
  readonly strum: boolean;
  readonly offset: number;
  readonly music: number;
  readonly effects: number;
};
export const DEFAULTS: Settings = { keys: ['b', 'v', 'c', 'x', 'z', ' '], strum: false, offset: 0, music: 80, effects: 45 };
export const label = (key: string) => (key === ' ' ? 'Space' : key.toUpperCase());
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const laneCount = (level: Level) => Math.min(5, LEVELS.indexOf(level) + 3);
export const visibleLanes = (count: number) => Array.from({ length: count }, (_, i) => count - 1 - i);
export function physicalKey(event: Pick<KeyboardEvent, 'key' | 'code'>) {
  if (/^(Key[A-Z]|Digit[0-9])$/.test(event.code)) return event.code.slice(-1).toLowerCase();
  return event.key.toLowerCase();
}
