import { useEffect, useRef, useState } from 'react';
import { cue, drumKit, pianoHit, tone } from './audio';
import { Run, WINDOW } from './engine';
import { stage } from './stage';
import { type Analysis, BEST_FIELD, clock, type Instrument, label, laneCount, type Level, physicalKey, type Settings, type Song } from './types';

export type Session = {
  readonly instrument: Instrument;
  readonly song: Song;
  readonly level: Level;
  readonly settings: Settings;
  readonly ctx: AudioContext;
  readonly buffer: AudioBuffer;
  readonly analysis: Analysis;
  readonly speed: number;
  readonly start: number;
  readonly end: number;
  readonly loop: boolean;
  readonly practice: boolean;
};
type Props = { readonly session: Session; readonly back: () => void; readonly save: (score: number) => Promise<void> };

export function Game({ session, back, save }: Props) {
  const { ctx, buffer, analysis, song, level, settings, speed, start, end, loop, practice } = session;
  const canvas = useRef<HTMLCanvasElement>(null);
  const hud = useRef<HTMLDivElement>(null);
  const [attempt, restart] = useState(0);
  const [paused, setPaused] = useState(false);
  const [result, setResult] = useState<Run>();
  const [error, setError] = useState('');
  const drums = session.instrument === 'Drums';
  const piano = session.instrument === 'Piano';
  const strum = session.instrument === 'Guitar' && settings.strum;
  const [best, setBest] = useState(song[BEST_FIELD[session.instrument]][level] ?? 0);
  const [record, setRecord] = useState(false);
  const actions = useRef({ pause: () => {}, resume: () => {} });
  function replay() {
    setResult(undefined);
    setError('');
    setPaused(false);
    restart((i) => i + 1);
  }
  useEffect(() => {
    const chart = drums ? analysis.drums : piano ? analysis.piano : analysis.charts;
    const notes = (chart?.[level] ?? []).filter((note) => note.time >= start && note.time < end).map((note) => ({ ...note, duration: Math.min(note.duration, end - note.time) }));
    if (!notes.length) {
      setError('No notes in this section. Choose a longer loop.');
      return;
    }
    const strike = drums ? drumKit(ctx, settings.effects) : undefined;
    const run = new Run(notes, speed, (grade) => {
      if (!grade || session.instrument === 'Guitar') cue(ctx, settings.effects, grade);
      else if (piano) {
        const note = notes[run.index - 1];
        if (note.midi) pianoHit(ctx, settings.effects, note.midi, speed, note.duration);
      }
    });
    const tick = Math.max(0.4, Math.min(0.8, 60 / song.bpm)) / speed;
    const zero = ctx.currentTime + tick * 3 + 0.06;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = speed;
    const gain = ctx.createGain();
    const stop = zero + (end - start) / speed;
    gain.gain.setValueAtTime(0, zero);
    gain.gain.linearRampToValueAtTime((settings.music / 100) * 0.9, zero + 0.012);
    gain.gain.setValueAtTime((settings.music / 100) * 0.9, stop - 0.035);
    gain.gain.linearRampToValueAtTime(0, stop);
    const spectrum = ctx.createAnalyser();
    spectrum.fftSize = 256;
    spectrum.smoothingTimeConstant = 0.72;
    source.connect(spectrum).connect(gain).connect(ctx.destination);
    const draw = stage(canvas.current!, settings.keys.slice(0, laneCount(level)), analysis.beats, speed, spectrum, session.instrument);
    source.start(zero, start);
    source.stop(stop);
    const clicks: OscillatorNode[] = [];
    if (settings.effects) for (let i = 3; i > 0; i--) clicks.push(tone(ctx, i === 1 ? 1046 : 698, settings.effects * 0.002, 0.1, zero - i * tick));
    let frame = 0,
      frozen = false,
      finished = false;
    const now = () => ctx.currentTime - (ctx.outputLatency || 0) - settings.offset / 1000;
    const position = () => start + (now() - zero) * speed;
    function pause() {
      if (frozen || finished) return;
      frozen = true;
      void ctx.suspend();
      setPaused(true);
    }
    function blur() {
      run.down.clear();
      pause();
    }
    function resume() {
      if (frozen && run.hold) {
        for (const lane of run.hold.lanes) if (!run.down.has(lane)) run.release(lane, position());
      }
      frozen = false;
      void ctx.resume();
      setPaused(false);
    }
    actions.current = { pause, resume };
    function input(e: KeyboardEvent) {
      if (finished || (e.type === 'keydown' && (e.metaKey || e.ctrlKey || e.altKey))) return;
      if (e.key === 'Escape' && e.type === 'keydown' && !e.repeat) {
        frozen ? resume() : pause();
        return;
      }
      const lane = settings.keys.indexOf(physicalKey(e));
      if (lane < 0 || (lane !== 5 && lane >= laneCount(level)) || (lane === 5 && !strum)) return;
      if (frozen) {
        if (e.type === 'keyup') run.down.delete(lane);
        else if (run.hold?.lanes.includes(lane)) run.down.add(lane);
        return;
      }
      e.preventDefault();
      if (e.repeat) return;
      const time = position();
      if (e.type === 'keyup') return run.release(lane, time);
      strike?.(lane);
      if (time >= start - WINDOW * speed) run.press(lane, time, strum);
      else if (lane !== 5) run.down.add(lane);
    }
    function animate() {
      frame = requestAnimationFrame(animate);
      if (frozen) return;
      const time = position();
      run.advance(time);
      draw(run, time, Math.min(3, Math.ceil((zero - now()) / tick)));
      const status = hud.current!.children;
      status[0].textContent = String(run.score).padStart(6, '0');
      status[1].textContent = `${run.streak} streak · ×${run.multiplier}`;
      status[2].textContent = `${clock(Math.max(start, Math.min(time, end)))} / ${clock(end)}`;
      (status[3] as HTMLElement).style.transform = `scaleX(${Math.min(1, Math.max(0, (time - start) / (end - start)))})`;
      if (time < end + 0.2 * speed) return;
      cancelAnimationFrame(frame);
      finished = true;
      if (loop) {
        restart((i) => i + 1);
        return;
      }
      setRecord(!practice && run.score > best);
      if (!practice) {
        setBest(Math.max(best, run.score));
        void save(run.score).catch(() => setError('Could not save this score. Check the local server.'));
      }
      setResult(run);
      if (settings.effects) [523, 659, 784, 1046].forEach((hz, i) => tone(ctx, hz, 0.001 * settings.effects, 0.38, ctx.currentTime + i * 0.085));
    }
    window.addEventListener('keydown', input);
    window.addEventListener('keyup', input);
    window.addEventListener('blur', blur);
    resume();
    animate();
    return () => {
      cancelAnimationFrame(frame);
      source.stop();
      for (const click of clicks) click.stop();
      window.removeEventListener('keydown', input);
      window.removeEventListener('keyup', input);
      window.removeEventListener('blur', blur);
    };
  }, [attempt, session]);
  return (
    <main className="game">
      <canvas ref={canvas} aria-label="Note highway" />
      <div className="hud" ref={hud}>
        <strong />
        <b />
        <span />
        <i />
      </div>
      <div className="track">
        {song.title} · {session.instrument} · {level}
        {practice && ` · Practice ${Math.round(speed * 100)}%`}
      </div>
      <div className="hint">
        {drums ? 'Strike the pads on the beat' : piano ? 'Play at the keys · Hold long bars' : strum ? `Hold lanes + ${label(settings.keys[5])} to strum` : 'Tap on the line · Hold tails'}
      </div>
      {!paused && !result && !error && (
        <button className="pause" onClick={() => actions.current.pause()}>
          Pause <kbd>Esc</kbd>
        </button>
      )}
      {(paused || result || error) && (
        <div className="scrim">
          <section className="sheet">
            <h1>{paused ? 'Paused' : result ? (record ? 'New best!' : practice ? 'Practice complete' : 'Track complete') : 'Empty section'}</h1>
            <p>
              {song.title} · {session.instrument} · {level}
            </p>
            {paused && <p>Press Esc to resume.{!drums && ' If you paused on a tail, hold its keys before resuming.'}</p>}
            {result && (
              <>
                <div className="score">
                  {result.score.toLocaleString()} <small>pts</small>
                </div>
                <p>
                  {result.accuracy}% accuracy · {result.longest} longest streak{!practice && ` · Best ${best.toLocaleString()}`}
                </p>
                <div className="stats">
                  <span>{result.perfect} perfect</span>
                  <span>{result.good} good</span>
                  <span>{result.missed} missed</span>
                  {!drums && <span>{result.dropped} dropped</span>}
                  <span>{result.mistakes} stray</span>
                </div>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="actions">
              {paused && (
                <button autoFocus className="primary" onClick={() => actions.current.resume()}>
                  Resume
                </button>
              )}
              {(paused || result) && (
                <button autoFocus={!!result} className={result ? 'primary' : ''} onClick={replay}>
                  {result ? 'Replay' : 'Restart'}
                </button>
              )}
              <button onClick={back}>Library</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
