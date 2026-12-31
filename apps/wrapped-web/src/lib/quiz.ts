import { soundtrack } from './soundtrack';
import { haptic } from './telegram';

export function getOptionClass(option: string, answer: string, picked: string | null): string {
  if (!picked) return 'option';
  if (option === answer) return 'option right';
  return option === picked ? 'option wrong' : 'option faded';
}

export function playAnswer(isRight: boolean): void {
  haptic('heavy');
  if (isRight) soundtrack.win();
  else soundtrack.lose();
}
