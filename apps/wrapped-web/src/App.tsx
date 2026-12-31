import { type ComponentType, type PointerEvent, useCallback, useEffect, useState } from 'react';
import { soundtrack, type SceneName } from './lib/soundtrack';
import { enterFullscreen, getInitData, haptic, initTelegram } from './lib/telegram';
import { getTrivia } from './lib/trivia';
import { getYearNotes } from './lib/year-notes';
import { AwardScene } from './scenes/AwardScene';
import { CharacterScene } from './scenes/CharacterScene';
import { CatScene } from './scenes/CatScene';
import { CourtScene } from './scenes/CourtScene';
import { CravingScene } from './scenes/CravingScene';
import { Finale } from './scenes/Finale';
import { Guess } from './scenes/Guess';
import { MeowScene } from './scenes/MeowScene';
import { NemesisScene } from './scenes/NemesisScene';
import { PettingScene } from './scenes/PettingScene';
import { RemindersScene } from './scenes/RemindersScene';
import { TripScene } from './scenes/TripScene';
import { TriviaScene } from './scenes/TriviaScene';
import type { SceneProps } from './scenes/types';
import { WhiteboardScene } from './scenes/WhiteboardScene';
import { YearRecord } from './scenes/YearRecord';
import type { Story } from './types';

type Scene = {
  readonly name: SceneName;
  readonly Component: ComponentType<SceneProps>;
};

function getScenes(story: Story): Scene[] {
  const hasCast = story.extras.cast !== undefined;
  const scenes: Array<Scene & { readonly isShown: boolean }> = [
    { name: 'guess', Component: Guess, isShown: story.workouts !== null },
    { name: 'trivia', Component: TriviaScene, isShown: hasCast && getTrivia(story, '').length > 0 },
    { name: 'record', Component: YearRecord, isShown: story.workouts !== null },
    { name: 'trip', Component: TripScene, isShown: story.trip !== null },
    { name: 'cat', Component: CatScene, isShown: story.extras.petDiary !== undefined },
    { name: 'meow', Component: MeowScene, isShown: hasCast },
    { name: 'nemesis', Component: NemesisScene, isShown: story.nemesis !== null },
    { name: 'craving', Component: CravingScene, isShown: story.craving !== null },
    { name: 'petting', Component: PettingScene, isShown: hasCast },
    { name: 'reminders', Component: RemindersScene, isShown: story.reminders !== null },
    { name: 'whiteboard', Component: WhiteboardScene, isShown: story.extras.whiteboard !== undefined },
    { name: 'court', Component: CourtScene, isShown: hasCast },
    { name: 'award', Component: AwardScene, isShown: hasCast && story.extras.award !== undefined },
    { name: 'character', Component: CharacterScene, isShown: true },
  ];
  return scenes.filter(({ isShown }) => isShown);
}

async function fetchStory(): Promise<Story> {
  const initData = getInitData();
  const response = await fetch('/api/wrapped', { headers: initData ? { 'X-Telegram-Init-Data': initData } : {} });
  if (!response.ok) throw new Error(`request_failed_${response.status}`);
  return response.json();
}

export function App() {
  const [story, setStory] = useState<Story | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [index, setIndex] = useState(-1); // -1 is the cover
  const [isDone, setIsDone] = useState(false);
  const [isMuted, setIsMuted] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        setStory(await fetchStory());
      } catch {
        setHasFailed(true);
      }
    };
    initTelegram();
    void load();
  }, []);

  const markDone = useCallback(() => setIsDone(true), []);
  const scenes = story ? getScenes(story) : [];
  const isFinale = index === scenes.length;

  const goTo = (next: number) => {
    if (next < 0 || next > scenes.length) return;
    soundtrack.setScene(scenes[next]?.name ?? 'finale');
    haptic('light');
    setIsDone(false);
    setIndex(next);
  };

  const start = () => {
    if (!story) return;
    soundtrack.setYear(getYearNotes(story.workouts?.days ?? [], story.year));
    soundtrack.start();
    enterFullscreen();
    goTo(0);
  };

  const toggleMute = () => {
    soundtrack.setMuted(!isMuted);
    setIsMuted(!isMuted);
  };

  const handleTap = (event: PointerEvent<HTMLElement>) => {
    if (index < 0 || (event.target as HTMLElement).closest('button, input')) return;
    const { left, width } = event.currentTarget.getBoundingClientRect();
    // Right to left, like the text: the left side moves forward
    goTo(event.clientX - left < width * 0.67 ? index + 1 : index - 1);
  };

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (index < 0 || event.target instanceof HTMLInputElement) return;
      if (event.key === 'ArrowLeft') goTo(index + 1);
      if (event.key === 'ArrowRight') goTo(index - 1);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  if (!story || index < 0) {
    const credit = story?.extras.nickname ? `בכיכובו של ${story.extras.nickname}` : 'בכיכובך';
    return (
      <main className="stage">
        <section className="scene cover">
          <p className="lead">{hasFailed ? 'התקליט נשרט' : 'הקרנת בכורה'}</p>
          <h1 dir="ltr">
            {story && (
              <>
                {String(story.year).slice(0, 2)}
                <br />
                {String(story.year).slice(2)}
              </>
            )}
          </h1>
          {hasFailed ? (
            <button type="button" onClick={() => window.location.reload()}>
              לנסות שוב
            </button>
          ) : (
            <button type="button" onClick={start} disabled={!story}>
              {story ? 'להתחיל, עם סאונד' : 'מקליטים את השנה שלך…'}
            </button>
          )}
          <small>{hasFailed ? 'לא הצלחתי לטעון את השנה שלך' : credit}</small>
        </section>
      </main>
    );
  }

  const Current = scenes[index]?.Component;
  return (
    <main className="stage" data-scene={isFinale ? 'finale' : scenes[index].name} onPointerUp={handleTap}>
      {Current ? <Current key={index} story={story} onDone={markDone} /> : <Finale story={story} onReplay={() => goTo(0)} />}
      <nav aria-label="התקדמות">
        {[...scenes, null].map((_, i) => (
          <i key={i} className={i <= index ? 'on' : ''} />
        ))}
      </nav>
      <button type="button" className="mute" onClick={toggleMute} aria-label={isMuted ? 'להפעיל סאונד' : 'להשתיק'}>
        {isMuted ? '🔇' : '🔊'}
      </button>
      {isDone && <p className="hint">הקש להמשך</p>}
    </main>
  );
}
