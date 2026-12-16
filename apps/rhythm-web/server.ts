import express, { type ErrorRequestHandler } from 'express';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { extname, join } from 'node:path';
import { env } from 'node:process';
import { promisify } from 'node:util';
import { createServer as vite } from 'vite';
import { z } from 'zod';
import { closeMongoConnections, createMongoConnection, getMongoCollection } from '../../src/core/mongo/mongo-connection';
import { type Analysis, BEST_FIELD, DEFAULTS, INSTRUMENTS, LEVELS, type Settings, type Song } from './src/types';

const run = promisify(execFile);
const root = join(homedir(), '.mmps-rhythm');
const dbPath = join(root, 'mongo');
const python = '.venv/bin/python';
const host = '127.0.0.1';
const port = 51873;
const db = 'Rhythm';
delete env.MONGO_DB_URL;
await mkdir(dbPath, { recursive: true, mode: 0o700 });
await run('ffmpeg', ['-version']);
if (!existsSync(python)) await run('python3', ['-m', 'venv', '.venv']);
try {
  await run(python, ['-c', 'import numpy, scipy']);
} catch {
  console.log('Installing local audio analysis tools…');
  await run(python, ['-m', 'pip', 'install', '-r', 'worker/requirements.txt']);
}
// A real, disk-backed mongod with a private port, never the bot database.
const mongo = await MongoMemoryServer.create({ instance: { dbPath, ip: host, storageEngine: 'wiredTiger' } });
env.MONGO_DB_URL = mongo.getUri();
await createMongoConnection(db);
const songs = getMongoCollection<Song>(db, 'songs');
const preferences = getMongoCollection<{ readonly _id: string; readonly settings: Settings; readonly layoutVersion?: number }>(db, 'preferences');
const formats = new Map([
  ['.mp3', 'mp3'],
  ['.wav', 'wav'],
  ['.flac', 'flac'],
  ['.m4a', 'mov'],
  ['.mp4', 'mov'],
]);
const media = (id: string) => join(root, `${id}.wav`);
const chart = (id: string) => join(root, `${id}.json`);

type ImportSource = { readonly data: Buffer; readonly format: string };
async function prepare(id: string, title: string, publish: (message: string) => void, origin?: ImportSource) {
  const cached = await songs.findOne({ _id: id });
  if (cached?.pianoCounts !== undefined && existsSync(media(id)) && existsSync(chart(id))) return cached;
  const input = join(root, `${id}.input`);
  const audio = join(root, `${id}.pending.wav`);
  const output = `${chart(id)}.pending`;
  try {
    const reuse = cached && existsSync(media(id));
    if (!reuse && origin) {
      publish('Decoding audio');
      await writeFile(input, origin.data);
      await run('ffmpeg', [
        '-nostdin',
        '-v',
        'error',
        '-y',
        '-protocol_whitelist',
        'file',
        '-f',
        origin.format,
        '-i',
        input,
        '-map',
        '0:a:0',
        '-ac',
        '2',
        '-ar',
        '44100',
        '-c:a',
        'pcm_s16le',
        '-t',
        '601',
        audio,
      ]);
    } else if (!reuse) {
      await run(python, ['worker/demo.py', audio]);
    }
    const source = reuse ? media(id) : audio;
    const seconds = Math.floor(((await stat(source)).size / 176400) * 100) / 100;
    if (seconds < 5 || seconds > 600) throw new Error('Choose a track between 5 seconds and 10 minutes.');
    publish('Finding beats and melodic accents');
    const task = run(python, ['-u', 'worker/analyze.py', source, output]);
    task.child.stdout?.on('data', (chunk) => publish(chunk.toString().trim()));
    await task;
    const { bpm, charts, drums, piano, pianoLike }: Analysis = JSON.parse(await readFile(output, 'utf8'));
    const countNotes = (parts: Analysis['charts']) => Object.fromEntries(LEVELS.map((level) => [level, parts[level].length])) as Song['counts'];
    const counts = countNotes(charts);
    const drumCounts = countNotes(drums);
    const pianoCounts = piano && LEVELS.every((level) => piano[level].length >= 2) ? countNotes(piano) : null;
    if (LEVELS.some((level) => counts[level] < 2)) throw new Error('No clear beats found. Try another track.');
    if (!reuse) await rename(audio, media(id));
    await rename(output, chart(id));
    const song = {
      _id: id,
      title: cached?.title ?? title,
      bpm,
      seconds,
      counts,
      drumCounts,
      pianoCounts,
      pianoLike: !!pianoCounts && (pianoLike || /\b(piano|pianoforte)\b/i.test(title)),
      pianoBest: cached?.pianoBest ?? {},
      drumBest: cached?.drumBest ?? {},
      best: cached?.best ?? {},
    };
    await songs.replaceOne({ _id: id }, song, { upsert: true });
    return song;
  } finally {
    await Promise.all([input, audio, output].map((path) => rm(path, { force: true })));
  }
}

const app = express();
const server = createServer(app);
const origin = `http://${host}:${port}`;
app.use((req, res, next) => {
  if (req.headers.host !== `${host}:${port}` || (req.headers.origin && req.headers.origin !== origin)) return res.sendStatus(403);
  next();
});
app.get('/api/library', async (_, res) => {
  const prefs = await preferences.findOne({ _id: 'player' });
  res.json({ songs: await songs.find().toArray(), settings: prefs?.settings ?? DEFAULTS });
});
let importing = false;
app.post('/api/import', express.raw({ type: 'application/octet-stream', limit: '120mb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body)) return res.status(415).send('Expected a local file as application/octet-stream.');
  const name = z.string().max(255).parse(req.query.name);
  const format = formats.get(extname(name).toLowerCase());
  if (!format) return res.status(400).send('Choose an MP3, WAV, FLAC, M4A or MP4 file.');
  const title = name.slice(0, -extname(name).length);
  if (importing) return res.status(409).send('Another track is being analyzed. Try again shortly.');
  importing = true;
  res.type('application/x-ndjson');
  try {
    const id = createHash('sha256').update(req.body).digest('hex');
    const song = await prepare(id, title, (message) => res.write(JSON.stringify({ message }) + '\n'), { data: req.body, format });
    res.end(JSON.stringify({ song }) + '\n');
  } catch (error) {
    console.error(error);
    const message = error instanceof Error && !('code' in error) ? error.message : 'Could not find playable audio. Check the file or try another recording.';
    res.end(JSON.stringify({ error: message }) + '\n');
  } finally {
    importing = false;
  }
});
const songId = z.string().regex(/^(demo|[a-f0-9]{64})$/);
app.get('/api/audio/:id', (req, res) => res.sendFile(`${songId.parse(req.params.id)}.wav`, { root }));
app.get('/api/chart/:id', (req, res) => res.sendFile(`${songId.parse(req.params.id)}.json`, { root }));
app.use('/api', express.json());
app.put('/api/settings', async (req, res) => {
  const volume = z.number().min(0).max(100);
  const settings = z
    .object({
      keys: z
        .array(z.string().regex(/^[a-z0-9 ]$/))
        .length(6)
        .refine((keys) => new Set(keys).size === 6),
      strum: z.boolean(),
      offset: z.number().min(-300).max(300),
      music: volume,
      effects: volume,
    })
    .parse(req.body);
  await preferences.updateOne({ _id: 'player' }, { $set: { settings, layoutVersion: 2 } }, { upsert: true });
  res.sendStatus(204);
});
app.put('/api/score/:id', async (req, res) => {
  const { level, score, instrument } = z.object({ level: z.enum(LEVELS), score: z.number().int().nonnegative(), instrument: z.enum(INSTRUMENTS) }).parse(req.body);
  const field = BEST_FIELD[instrument];
  const result = await songs.findOneAndUpdate({ _id: songId.parse(req.params.id) }, { $max: { [`${field}.${level}`]: score } }, { returnDocument: 'after' });
  if (!result) return res.sendStatus(404);
  res.json(result);
});
const onError: ErrorRequestHandler = (error, _req, res, _next) => {
  console.error(error);
  if (error instanceof z.ZodError) return res.status(400).send('Invalid selection.');
  res.status(500).send('Local library unavailable. Check the game terminal.');
};
app.use('/api', onError);
const dev = await vite({ server: { middlewareMode: true, hmr: { server }, cors: false, fs: { allow: [process.cwd()], deny: ['**/.venv/**', '**/.env*', '**/.git/**'] } }, envDir: false });
app.use(dev.middlewares);
await preferences.updateOne({ _id: 'player', layoutVersion: { $exists: false }, 'settings.keys': ['d', 'f', 'j', 'k', 'l', ' '] }, { $set: { 'settings.keys': DEFAULTS.keys, layoutVersion: 2 } });
await prepare('demo', 'Solar Drift', console.log);
for await (const track of songs.find({ pianoCounts: { $exists: false } })) {
  if (existsSync(media(track._id))) await prepare(track._id, track.title, console.log);
}
server.listen(port, host, () => console.log(`Slipwave: ${origin}`));
async function shutdown() {
  server.close();
  await dev.close();
  await closeMongoConnections();
  await mongo.stop({ doCleanup: false });
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
