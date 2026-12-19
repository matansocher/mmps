import { useEffect, useRef, useState } from 'react';
import { tone } from './audio';
import { COLORS } from './stage';
import { DEFAULTS, type Instrument, KIT, label, physicalKey, type Settings, visibleLanes } from './types';

export function Controls({
  instrument,
  initial,
  close,
  save,
}: {
  readonly instrument: Instrument;
  readonly initial: Settings;
  readonly close: () => void;
  readonly save: (s: Settings) => Promise<void>;
}) {
  const drums = instrument === 'Drums';
  const guitar = instrument === 'Guitar';
  const [s, set] = useState(initial);
  const [binding, bind] = useState(-1);
  const [error, fail] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const calibration = useRef<AudioContext | null>(null);
  const [listening, listen] = useState(false);
  const [taps, count] = useState(0);
  useEffect(() => {
    dialog.current!.showModal();
    return () => {
      void calibration.current?.close();
    };
  }, []);
  function calibrate() {
    const ctx = new AudioContext();
    calibration.current = ctx;
    const first = ctx.currentTime + 0.6;
    const offsets: number[] = [];
    listen(true);
    count(0);
    for (let i = 0; i < 10; i++) tone(ctx, 880, 0.13, 0.1, first + i * 0.65);
    let previous = -1;
    ctx.onstatechange = () => {
      if (ctx.state === 'closed') window.removeEventListener('keydown', tap);
    };
    function tap(event: KeyboardEvent) {
      if (event.key !== ' ' || event.repeat) return;
      event.preventDefault();
      const elapsed = ctx.currentTime - first - (ctx.outputLatency || 0);
      const i = Math.round(elapsed / 0.65);
      if (i <= previous || i > 9) return;
      previous = i;
      offsets.push(Math.round(1000 * (elapsed - 0.65 * i)));
      count(offsets.length);
      if (offsets.length === 6) {
        offsets.sort((a, b) => a - b);
        set((current) => ({ ...current, offset: Math.max(-300, Math.min(300, Math.round((offsets[2] + offsets[3]) / 2))) }));
        stop();
      }
    }
    function stop() {
      if (calibration.current !== ctx) return;
      window.removeEventListener('keydown', tap);
      void ctx.close();
      calibration.current = null;
      listen(false);
      if (offsets.length < 6) fail('Tap Space on six clicks to measure your timing.');
    }
    fail('');
    window.addEventListener('keydown', tap);
    window.setTimeout(stop, 7200);
  }
  return (
    <dialog
      ref={dialog}
      className="sheet"
      onCancel={close}
      onKeyDown={(e) => {
        if (binding < 0) return;
        e.preventDefault();
        if (e.key === 'Escape') {
          bind(-1);
          return;
        }
        const key = physicalKey(e);
        if (!/^[a-z0-9 ]$/.test(key)) {
          fail('Use a letter, number or Space.');
          return;
        }
        const keys = [...s.keys];
        const old = keys.indexOf(key);
        if (old !== -1) keys[old] = keys[binding];
        keys[binding] = key;
        set({ ...s, keys });
        bind(-1);
        fail('');
      }}
    >
      <h1>Controls & sound</h1>
      {guitar && (
        <div className="levels">
          {['Tap', 'Strum'].map((name, i) => (
            <button key={name} aria-pressed={s.strum === !!i} onClick={() => set({ ...s, strum: !!i })}>
              {name}
            </button>
          ))}
        </div>
      )}
      <p>
        {drums
          ? 'Tap each drum on the beat. Strike linked pads together.'
          : guitar && s.strum
            ? 'Hold the matching keys, then press the strum key.'
            : 'Tap keys together for chords. Hold long notes to the end.'}
      </p>
      <div className="bindings">
        {visibleLanes(5)
          .concat(guitar ? [5] : [])
          .map((i) => (
            <button key={i} onClick={() => bind(i)} style={{ color: COLORS[i] ?? 'inherit' }}>
              {drums ? KIT[i] : i === 5 ? 'Strum' : `${guitar ? 'Lane' : 'Key'} ${i + 1}`}
              <b>{binding === i ? '…' : label(s.keys[i])}</b>
            </button>
          ))}
      </div>
      <p>{binding === -1 ? 'Select a key to change it.' : 'Press a letter, number or Space. Esc cancels.'}</p>
      {(['music', 'effects', 'offset'] as const).map((field) => (
        <label className="range" key={field}>
          {field === 'offset' ? 'Timing' : field}
          <input type="range" min={field === 'offset' ? -300 : 0} max={field === 'offset' ? 300 : 100} value={s[field]} onChange={(e) => set({ ...s, [field]: +e.target.value })} />
          <output>
            {s[field]}
            {field === 'offset' ? ' ms' : '%'}
          </output>
        </label>
      ))}
      <p>Positive timing moves the targets later. Use headphones for calibration.</p>
      <button disabled={listening} onClick={calibrate}>
        {listening ? `Tap Space on each click · ${taps}/6` : taps === 6 ? 'Calibrate again' : 'Calibrate timing'}
      </button>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button
          disabled={listening || binding !== -1}
          className="primary"
          onClick={async () => {
            try {
              await save(s);
            } catch {
              fail('Settings not saved. Check the local server.');
            }
          }}
        >
          Save
        </button>
        <button onClick={close}>Cancel</button>
        <button
          onClick={() => {
            set(DEFAULTS);
            bind(-1);
          }}
        >
          Reset
        </button>
      </div>
    </dialog>
  );
}
