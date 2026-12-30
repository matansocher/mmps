import { useEffect } from 'react';
import { useTimeline } from '../lib/hooks';
import { soundtrack } from '../lib/soundtrack';
import { haptic } from '../lib/telegram';
import type { SceneProps } from './types';

const FIRST_DESIGN_MS = 900;
const DESIGN_MS = 1900;

export function WhiteboardScene({ story, onDone }: SceneProps) {
  const board = story.extras.whiteboard;
  const designs = board?.designs ?? [];
  const phase = useTimeline([...designs, null].map((_, i) => FIRST_DESIGN_MS + i * DESIGN_MS));
  const isStamped = phase > designs.length;

  useEffect(() => {
    if (phase === 0) return;
    if (isStamped) {
      soundtrack.thud(0.8);
      haptic('heavy');
      onDone();
    } else {
      soundtrack.scribble();
    }
  }, [phase, isStamped, onDone]);

  if (!board) return null;

  return (
    <section className="scene whiteboard">
      <h2>{board.title}</h2>
      <div className="wall">
        {designs.map(({ name, steps }, i) => (
          <div key={name} className="design">
            {phase > i && (
              <>
                <h3>{name}</h3>
                <ol>
                  {steps.map((step, j) => (
                    <li key={step} style={{ '--i': j } as React.CSSProperties}>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </div>
        ))}
      </div>
      <div className="slot">{isStamped && <p className="verdict slam">{board.punchline}</p>}</div>
    </section>
  );
}
