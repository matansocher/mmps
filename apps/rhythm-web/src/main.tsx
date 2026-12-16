import '@fontsource/barlow-condensed/latin-800.css';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Game, type Session } from './game';
import { Controls } from './settings';
import { COLORS } from './stage';
import { clock, DEFAULTS, type Instrument, KIT, label, laneCount, LEVELS, type Level, type Settings, type Song } from './types';
import './style.css';

async function request(path: string, value?: unknown) {
  const response = await fetch('/api/' + path, value === undefined ? {} : { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
  if (!response.ok) throw new Error('Cannot reach the local library. Restart npm run dev:rhythm.');
  return response;
}

function Vinyl({ song }: { readonly song: Song }) {
  const seed = song._id === 'demo' ? 0 : parseInt(song._id.slice(0, 4), 16);
  return (
    <svg className="vinyl" viewBox="-220 -220 440 440" aria-hidden="true" style={{ filter: `hue-rotate(${seed % 360}deg)` }}>
      <circle r="207" fill="#12151a" />
      {Array.from({ length: 105 }, (_, i) => (
        <circle key={i} r={96 + i} fill="none" stroke={i % 6 ? '#313236' : '#6b574c'} strokeWidth={0.45} />
      ))}
      <g className="grooves">
        {Array.from({ length: 168 }, (_, i) => {
          const angle = (i * Math.PI) / 84;
          const r = 129 + 17 * Math.cos(6 * angle + seed) + 33 * Math.sin(3 * angle) + 10 * Math.sin(15 * angle);
          return <ellipse key={i} rx={r} ry={r * 0.36} transform={`rotate(${(i * 360) / 168}) translate(16 0)`} fill="none" stroke={i % 3 ? '#ff5b36' : '#ffcc87'} strokeWidth=".85" />;
        })}
      </g>
      <circle r="60" fill="#ff613d" />
      <path d="M-59 0H59M-58 7H58M-56 15H56M-53 24H53M-47 34H47M-38 44H38" stroke="#14161b" strokeWidth="4" />
      <circle r="10" fill="#15171d" />
      <circle r="5" fill="#ffedd4" />
    </svg>
  );
}

function App() {
  const [songs, setSongs] = useState<Song[]>([]);
  const [selected, select] = useState('');
  const song = songs.find((s) => s._id === selected);
  const [settings, configure] = useState<Settings>(DEFAULTS);
  const [instrument, selectInstrument] = useState<Instrument>('Drums');
  const drums = instrument === 'Drums';
  const [dragging, drag] = useState(false);
  const [link, setLink] = useState('');
  const [authorized, authorize] = useState(false);
  const [level, choose] = useState<Level>('Easy');
  const [editing, edit] = useState(false);
  const [practice, train] = useState(false);
  const [speed, rate] = useState(0.8);
  const [loop, repeat] = useState(false);
  const [start, from] = useState(0);
  const [end, to] = useState(0);
  const [busy, status] = useState('Opening library');
  const [error, fail] = useState('');
  const [session, play] = useState<Session>();
  function pick(track: Song) {
    select(track._id);
    from(0);
    to(track.seconds);
    fail('');
  }
  useEffect(() => {
    async function load() {
      try {
        const data = await (await request('library')).json();
        setSongs(data.songs);
        configure(data.settings);
        pick(data.songs[0]);
      } catch (e) {
        fail(String(e));
      } finally {
        status('');
      }
    }
    void load();
  }, []);
  function update(track: Song) {
    setSongs((list) => [track, ...list.filter((s) => s._id !== track._id)]);
  }
  async function upload(file?: File) {
    if (busy) return;
    fail('');
    status(file ? 'Reading file' : 'Checking YouTube link');
    try {
      if (file && file.size > 120 * 1024 ** 2) throw new Error('Choose a file smaller than 120 MB.');
      const response = await fetch(file ? `/api/import?name=${encodeURIComponent(file.name)}` : '/api/import', {
        method: 'POST',
        headers: { 'Content-Type': file ? 'application/octet-stream' : 'application/json' },
        body: file ?? JSON.stringify({ url: link.trim(), authorized }),
      });
      if (!response.ok) throw new Error(await response.text());
      const stream = response.body!.getReader();
      const decoder = new TextDecoder();
      let pending = '';
      while (true) {
        const { done, value } = await stream.read();
        if (done) throw new Error('Import interrupted. Please retry.');
        const lines = (pending + decoder.decode(value, { stream: true })).split('\n');
        pending = lines.pop()!;
        for (const line of lines) {
          const item = JSON.parse(line);
          if (item.error) throw new Error(item.error);
          if (item.song) {
            if (!file) {
              setLink('');
              authorize(false);
            }
            update(item.song);
            pick(item.song);
            return;
          }
          status(item.message);
        }
      }
    } catch (e) {
      fail(String(e));
    } finally {
      status('');
    }
  }
  async function launch() {
    if (!song || busy) return;
    status('Loading track');
    fail('');
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    try {
      await ctx.resume();
      const [audio, chart] = await Promise.all([request('audio/' + song._id), request('chart/' + song._id)]);
      const buffer = await ctx.decodeAudioData(await audio.arrayBuffer());
      play({
        song,
        instrument,
        settings,
        level,
        ctx,
        buffer,
        analysis: await chart.json(),
        speed: practice ? speed : 1,
        start: practice ? start : 0,
        end: practice ? end : song.seconds,
        loop: practice && loop,
        practice,
      });
    } catch (e) {
      await ctx.close();
      fail(String(e));
    } finally {
      status('');
    }
  }
  if (session)
    return (
      <Game
        session={session}
        back={() => {
          void session.ctx.close();
          play(undefined);
        }}
        save={async (score) => update(await (await request('score/' + session.song._id, { level: session.level, instrument, score })).json())}
      />
    );
  return (
    <main
      className="library"
      onDragOver={(e) => {
        e.preventDefault();
        drag(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) drag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        drag(false);
        const file = e.dataTransfer.files[0];
        if (file) void upload(file);
      }}
    >
      <header>
        <div className="brand">
          <svg viewBox="0 0 64 48" aria-hidden="true">
            <path d="M0 25H9L19 7L21 40L35 5L38 41L49 22H64" fill="none" stroke="currentColor" strokeWidth="6" />
          </svg>
          Slipwave
        </div>
        <div className="instruments" role="group" aria-label="Instrument">
          {(['Drums', 'Guitar'] as const).map((name) => (
            <button key={name} aria-pressed={instrument === name} onClick={() => selectInstrument(name)}>
              <svg viewBox="0 0 32 32" aria-hidden="true">
                {name === 'Drums' ? (
                  <path d="M3 15a13 5 0 1 0 26 0 13 5 0 1 0-26 0Zm0 0v9c0 7 26 7 26 0v-9M10 20v8m12-8v8M6 3l12 12M26 3 14 15" />
                ) : (
                  <path d="m14 13 12-11 4 4-11 12c3 7-4 13-11 11-7-2-8-11-3-14 4-3 4 0 9-2Zm-5 8 3 3m0-6 3 3M24 5l3 3" />
                )}
              </svg>
              {name}
            </button>
          ))}
        </div>
        <button onClick={() => edit(true)}>Controls & sound</button>
      </header>
      <div className="layout">
        <aside>
          <div className="row">
            <h2>Library</h2>
            <label className="import">
              Import song
              <input
                type="file"
                aria-label="Import song"
                disabled={!!busy}
                accept=".mp3,.wav,.flac,.m4a,.mp4"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void upload(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          <div className={`drop ${dragging ? 'dragging' : ''}`}>
            Drop an MP3, WAV, FLAC, M4A or MP4 here.<small>Up to 120 MB · Stays on this computer</small>
          </div>
          <form
            className="youtube"
            onSubmit={(e) => {
              e.preventDefault();
              void upload();
            }}
          >
            <label htmlFor="video">YouTube link</label>
            <div>
              <input
                id="video"
                type="url"
                required
                maxLength={2048}
                placeholder="https://youtu.be/…"
                value={link}
                disabled={!!busy}
                onChange={(e) => {
                  setLink(e.target.value);
                  authorize(false);
                  fail('');
                }}
              />
              <button disabled={!!busy || !link.trim() || !authorized}>Import</button>
            </div>
            {link.trim() && (
              <label className="permission">
                <input type="checkbox" required checked={authorized} disabled={!!busy} onChange={(e) => authorize(e.target.checked)} />
                <span>I have permission from YouTube and the rights holder to download and process this video.</span>
              </label>
            )}
          </form>
          <div role="status">{busy}</div>
          {error && <p role="alert">{error}</p>}
          <div className="songs">
            {songs.map((s) => (
              <button key={s._id} className="song" aria-pressed={s === song} onClick={() => pick(s)}>
                <Vinyl song={s} />
                <span>
                  {s.title}
                  <small>
                    {s._id === 'demo' ? 'Original demo' : 'Local track'} · {Math.round(s.bpm)} BPM
                  </small>
                </span>
                <time>{clock(s.seconds)}</time>
              </button>
            ))}
          </div>
        </aside>
        {song && (
          <section className="setup">
            <div className="cover">
              <Vinyl song={song} />
              <h1 className={song.title.length > 16 ? 'long' : ''}>{song.title}</h1>
            </div>
            <div className="row">
              <h2>Difficulty</h2>
              <span>Best {(drums ? song.drumBest : song.best)[level]?.toLocaleString() ?? '—'}</span>
            </div>
            <div className="levels">
              {LEVELS.map((l) => (
                <button key={l} aria-pressed={l === level} onClick={() => choose(l)}>
                  {l}
                </button>
              ))}
            </div>
            <div className="row keys">
              <div className={drums ? 'kit' : 'frets'}>
                {settings.keys.slice(0, laneCount(level)).map((key, i) => (
                  <span key={key}>
                    <kbd style={{ color: COLORS[i] }}>{label(key)}</kbd>
                    {drums && <small>{KIT[i]}</small>}
                  </span>
                ))}
                {!drums && settings.strum && (
                  <>
                    {' '}
                    + <kbd>{label(settings.keys[5])}</kbd>
                  </>
                )}
              </div>
              <span>{drums ? `${song.drumCounts[level]} hits` : `${song.counts[level]} notes`}</span>
            </div>
            <p>
              {drums
                ? 'Tap as each disc lands on its drum.'
                : `${settings.strum ? `Hold the keys and press ${label(settings.keys[5])} on the line.` : 'Tap when notes cross the line.'} Hold tails to the end.`}
              {laneCount(level) >= 4 ? ' Play linked pairs together.' : ''}
            </p>
            {practice && (
              <div className="practice">
                <label>
                  Speed{' '}
                  <select value={speed} onChange={(e) => rate(+e.target.value)}>
                    {[0.5, 0.65, 0.8, 0.9, 1].map((s) => (
                      <option value={s} key={s}>
                        {s * 100}%
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  From (s) <input type="number" min={0} max={end - 2} value={start} onChange={(e) => from(Math.max(0, Math.min(+e.target.value, end - 2)))} />
                </label>
                <label>
                  To (s){' '}
                  <input type="number" min={start + 2} max={song.seconds} value={end} onChange={(e) => to(Math.min(+e.target.value, song.seconds))} onBlur={() => to(Math.max(start + 2, end))} />
                </label>
                <label>
                  <input type="checkbox" checked={loop} onChange={(e) => repeat(e.target.checked)} /> Loop
                </label>
                <small>Practice runs don’t change your best.</small>
              </div>
            )}
            <div className="actions">
              <button className="primary" disabled={!!busy || (practice && end - start < 2)} onClick={launch}>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M3 1L15 8L3 15Z" fill="currentColor" />
                </svg>
                {practice ? 'Start practice' : 'Play track'}
              </button>
              <button aria-pressed={practice} onClick={() => train(!practice)}>
                Practice
              </button>
            </div>
          </section>
        )}
      </div>
      {editing && (
        <Controls
          drums={drums}
          initial={settings}
          close={() => edit(false)}
          save={async (s) => {
            await request('settings', s);
            configure(s);
            edit(false);
          }}
        />
      )}
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
