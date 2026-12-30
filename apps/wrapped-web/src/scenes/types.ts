import type { Story } from '../types';

export type SceneProps = {
  readonly story: Story;
  readonly onDone: () => void; // the scene played out, so the "tap to continue" hint can show
};
