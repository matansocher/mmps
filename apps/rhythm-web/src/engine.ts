import type { Note } from './types';

export const WINDOW = 0.135;
export class Run {
  readonly down = new Set<number>();
  private readonly taps = new Map<number, number>();
  index = 0;
  score = 0;
  streak = 0;
  longest = 0;
  perfect = 0;
  good = 0;
  missed = 0;
  dropped = 0;
  mistakes = 0;
  hold?: Note;
  feedback = '';
  judgedAt = -Infinity;
  delta = 0;
  constructor(
    readonly notes: Note[],
    readonly speed: number,
    readonly sound: (grade: number) => void,
  ) {}
  get multiplier() {
    return Math.min(4, 1 + Math.floor(this.streak / 10));
  }
  get accuracy() {
    return Math.round((100 * (this.perfect + this.good * 0.7 - this.dropped * 0.3)) / Math.max(1, this.notes.length + this.mistakes));
  }
  private judge(text: string, time: number, grade: number) {
    this.feedback = text;
    this.judgedAt = time;
    if (!grade) this.streak = 0;
    this.sound(grade);
  }
  private miss(time: number) {
    this.index++;
    this.missed++;
    this.judge('Miss', time, 0);
  }
  advance(time: number) {
    if (this.hold && time >= this.hold.time + this.hold.duration - 0.055 * this.speed) {
      this.score += 50 * this.multiplier;
      this.hold = undefined;
    }
    while (this.notes[this.index]?.time < time - WINDOW * this.speed) {
      this.miss(time);
    }
  }
  release(lane: number, time: number) {
    this.advance(time);
    this.down.delete(lane);
    this.taps.delete(lane);
    if (this.hold?.lanes.includes(lane)) this.releaseHold(time);
  }
  press(lane: number, time: number, strum: boolean) {
    this.advance(time);
    if (lane !== 5) this.down.add(lane);
    if (strum !== (lane === 5)) return;
    let note = this.notes[this.index];
    const next = this.notes[this.index + 1];
    // Dense runs can have overlapping windows. Don't let a skipped note swallow the next attack.
    if (next && time > (note.time + next.time) / 2 && next.time - time <= WINDOW * this.speed) {
      this.miss(time);
      note = next;
    }
    if (!note || time < note.time - WINDOW * this.speed) {
      if (time >= 0 && note) {
        this.mistakes++;
        this.judge('Too soon', time, 0);
      }
      return;
    }
    if (strum ? this.down.size !== note.lanes.length || !note.lanes.every((key) => this.down.has(key)) : !note.lanes.includes(lane)) {
      this.mistakes++;
      this.judge('Off key', time, 0);
      return;
    }
    if (!strum) {
      this.taps.set(lane, time);
      if (!note.lanes.every((key) => time - (this.taps.get(key) ?? -Infinity) <= 0.085 * this.speed)) return;
      this.taps.clear();
    }
    if (note.duration > 0 && this.hold) this.releaseHold(time);
    this.delta = (time - note.time) / this.speed;
    const perfect = Math.abs(this.delta) <= 0.055;
    if (perfect) this.perfect++;
    else this.good++;
    this.score += (perfect ? 100 : 70) * this.multiplier * note.lanes.length;
    this.longest = Math.max(++this.streak, this.longest);
    this.index++;
    if (note.duration > 0) this.hold = note;
    this.judge(perfect ? 'Perfect' : this.delta < 0 ? 'Early' : 'Late', time, perfect ? 2 : 1);
  }
  private releaseHold(time: number) {
    this.hold = undefined;
    this.dropped++;
    this.judge('Released early', time, 0);
  }
}
