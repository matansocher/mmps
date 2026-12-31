// The whole soundtrack is synthesized here: one steady beat, and every scene swaps the instruments on the next bar.
export type SceneName = 'cover' | 'guess' | 'trivia' | 'record' | 'trip' | 'cat' | 'meow' | 'nemesis' | 'craving' | 'petting' | 'reminders' | 'whiteboard' | 'court' | 'award' | 'character' | 'finale';

type Groove = {
  readonly roots: readonly number[]; // MIDI note of each bar
  readonly scale: readonly number[]; // semitones above the root
  readonly kick?: string;
  readonly snare?: string;
  readonly hat?: string;
  readonly taiko?: string;
  readonly bass?: string; // x = root, o = octave, f = fifth
  readonly lead?: string; // digits are scale steps
  readonly leadVoice?: OscillatorType;
  readonly pad?: 'major' | 'minor';
};

const STEP_SECONDS = 60 / 108 / 4;
const STEPS_PER_BAR = 16;
const LOOKAHEAD_SECONDS = 0.15;
const PENTATONIC = [0, 3, 5, 7, 10];
const JAPANESE = [0, 1, 5, 7, 8]; // the "in" scale

const GROOVES: Record<SceneName, Groove> = {
  cover: { roots: [45, 41], scale: PENTATONIC, pad: 'minor', hat: '....x.......x...' },
  guess: { roots: [45, 45, 41, 43], scale: PENTATONIC, kick: 'x...x...x...x...', hat: '..x...x...x...x.', bass: 'x..x..x.x..x..o.', lead: '0...2...3...2...', leadVoice: 'square' },
  trivia: {
    roots: [43, 43, 46, 48],
    scale: PENTATONIC,
    kick: 'x.....x.x.....x.',
    snare: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    bass: 'x..x....x..o..f.',
    lead: '0.....2.....1...',
    leadVoice: 'square',
  },
  record: { roots: [45, 41, 48, 43], scale: PENTATONIC, kick: 'x.......x.......', hat: 'x.x.x.x.x.x.x.x.', pad: 'minor' },
  trip: { roots: [50, 50, 48, 50], scale: JAPANESE, taiko: 'X..x..x.X...x.xx', lead: '4..3..1.0.....1.', leadVoice: 'triangle' },
  cat: { roots: [41, 46, 43, 48], scale: [0, 4, 7, 9, 10], hat: 'x..xx..xx..xx..x', bass: 'x...f...o...f...', lead: '..2..3....1.4...', leadVoice: 'triangle' },
  meow: { roots: [48, 53, 50, 43], scale: [0, 4, 7, 9, 10], hat: '..x...x...x...x.', bass: 'x.....f.o.....f.' },
  nemesis: {
    roots: [40, 40, 41, 39],
    scale: [0, 1, 3, 6, 7],
    kick: 'x..x..x.x..x..x.',
    snare: '....x.......x..x',
    hat: 'xxxxxxxxxxxxxxxx',
    bass: 'xxoxxxoxxxoxxfox',
    lead: '4.3.2.1.0...1...',
    leadVoice: 'sawtooth',
  },
  craving: {
    roots: [43, 43, 48, 43],
    scale: [0, 2, 4, 7, 9],
    kick: 'x.....x.x.......',
    snare: '....x.......x...',
    hat: 'x.xxx.x.x.xxx.x.',
    bass: 'x..o..f.x.x..o..',
    lead: '..2...3...4.3...',
    leadVoice: 'square',
  },
  petting: {
    roots: [45, 48, 50, 52],
    scale: PENTATONIC,
    kick: 'x...x...x...x...',
    snare: '..x...x...x...x.',
    hat: 'xxxxxxxxxxxxxxxx',
    bass: 'xoxoxoxoxoxoxoxo',
    lead: '0.1.2.3.4.3.2.1.',
    leadVoice: 'square',
  },
  reminders: { roots: [48, 45, 41, 43], scale: PENTATONIC, hat: 'x...x...x...x...', kick: 'x...............', bass: 'x.......f.......', lead: '4.2.4.2.3.1.3.1.', leadVoice: 'triangle' },
  whiteboard: { roots: [45, 48, 41, 43], scale: PENTATONIC, kick: 'x...x...x...x...', hat: '..x...x...x...x.', bass: 'x.x.o.x.x.x.o.f.', lead: '0123432101234321', leadVoice: 'square' },
  court: { roots: [38, 38, 43, 45], scale: [0, 2, 3, 7, 8], taiko: 'X.......X.....x.', bass: 'x...f...x...f...', lead: '4...3...2...0...', leadVoice: 'triangle' },
  award: {
    roots: [48, 53, 55, 48],
    scale: [0, 2, 4, 7, 9],
    kick: 'x.......x.......',
    snare: '......xx......xx',
    hat: 'x...x...x...x...',
    bass: 'x.......f.......',
    lead: '0.2.3...4.3.2...',
    leadVoice: 'triangle',
    pad: 'major',
  },
  character: { roots: [40], scale: PENTATONIC, snare: 'xxxxxxxxxxxxxxxx', kick: 'x.......x.......' },
  finale: { roots: [45, 41, 48, 43], scale: PENTATONIC, kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', bass: 'x..x..o.x..x..f.', pad: 'minor' },
};

const toFrequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

class Soundtrack {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private echo: DelayNode | null = null;
  private noise: AudioBuffer | null = null;
  private scene: SceneName = 'cover';
  private groove: Groove = GROOVES.cover;
  private step = 0;
  private nextStepAt = 0;
  private yearNotes: ReadonlyArray<number | null> = [];
  private yearStep = 0;
  private isMuted = false;

  // Browsers only allow audio from inside a tap.
  start(): void {
    if (this.context || typeof AudioContext === 'undefined') return;
    const context = new AudioContext();
    const master = context.createGain();
    const compressor = context.createDynamicsCompressor();
    const echo = context.createDelay();
    const feedback = context.createGain();
    master.gain.value = this.isMuted ? 0 : 0.7;
    echo.delayTime.value = STEP_SECONDS * 3;
    feedback.gain.value = 0.32;
    echo.connect(feedback).connect(echo);
    echo.connect(master);
    master.connect(compressor).connect(context.destination);

    const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

    this.context = context;
    this.master = master;
    this.echo = echo;
    this.noise = noise;
    this.nextStepAt = context.currentTime + 0.05;
    void context.resume();
    setInterval(() => this.schedule(), 40);
    document.addEventListener('visibilitychange', () => void (document.hidden ? context.suspend() : context.resume()));
  }

  setScene(scene: SceneName): void {
    this.scene = scene;
    this.yearStep = 0;
  }

  setMuted(isMuted: boolean): void {
    this.isMuted = isMuted;
    if (this.context && this.master) this.master.gain.setTargetAtTime(isMuted ? 0 : 0.7, this.context.currentTime, 0.05);
  }

  // One entry per day of the year: a scale step for a workout, null for silence. The finale plays them as a melody.
  setYear(notes: ReadonlyArray<number | null>): void {
    this.yearNotes = notes;
  }

  playDay(dayIndex: number): void {
    const note = this.yearNotes[dayIndex];
    if (note === null || note === undefined || !this.context) return;
    this.tone(this.getYearPitch(note), this.context.currentTime, 0.35, 'triangle', 0.16, true);
  }

  thud(pitch = 1): void {
    if (this.context) this.drum(this.context.currentTime, 130 * pitch, 0.22, 0.6);
  }

  click(): void {
    if (this.context) this.hiss(this.context.currentTime, 0.025, 3500, 0.12);
  }

  ping(): void {
    if (!this.context) return;
    this.tone(1318, this.context.currentTime, 0.18, 'sine', 0.12, false);
    this.tone(1760, this.context.currentTime + 0.08, 0.25, 'sine', 0.1, false);
  }

  win(): void {
    [0, 4, 7, 12, 16].forEach((interval, i) => this.tone(toFrequency(69 + interval), (this.context?.currentTime ?? 0) + i * 0.07, 0.6, 'triangle', 0.2, true));
    this.crash();
  }

  lose(): void {
    [0, -1, -2, -3].forEach((interval, i) => this.tone(toFrequency(57 + interval), (this.context?.currentTime ?? 0) + i * 0.2, i === 3 ? 0.9 : 0.2, 'sawtooth', 0.14, false));
  }

  purr(): void {
    if (!this.context) return;
    // Short low bursts, 24 a second, are what makes it a purr and not a hum
    for (let i = 0; i < 30; i++) this.tone(70 + (i % 2) * 12, this.context.currentTime + i / 24, 0.04, 'sawtooth', 0.4, false, 320);
  }

  meow(seconds: number): void {
    if (!this.context || !this.master) return;
    const at = this.context.currentTime + 0.05;
    const oscillator = this.context.createOscillator();
    const mouth = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    oscillator.type = 'sawtooth';
    oscillator.frequency.setValueAtTime(480, at);
    oscillator.frequency.linearRampToValueAtTime(760, at + seconds * 0.35);
    oscillator.frequency.linearRampToValueAtTime(420, at + seconds);
    // The mouth opens and closes, which turns a buzz into "me-ow"
    mouth.type = 'bandpass';
    mouth.Q.value = 3;
    mouth.frequency.setValueAtTime(700, at);
    mouth.frequency.linearRampToValueAtTime(2200, at + seconds * 0.4);
    mouth.frequency.linearRampToValueAtTime(600, at + seconds);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(0.6, at + seconds * 0.25);
    gain.gain.linearRampToValueAtTime(0.0001, at + seconds);
    oscillator.connect(mouth).connect(gain).connect(this.master);
    oscillator.start(at);
    oscillator.stop(at + seconds + 0.02);
  }

  gavel(): void {
    this.thud(2.2);
    setTimeout(() => this.thud(2.2), 170);
  }

  scribble(): void {
    if (!this.context) return;
    for (let i = 0; i < 4; i++) this.hiss(this.context.currentTime + i * 0.07, 0.06, 2600 + i * 500, 0.1);
  }

  crash(): void {
    if (this.context) this.hiss(this.context.currentTime, 1.4, 5000, 0.3);
  }

  private getYearPitch(note: number): number {
    return toFrequency(69 + PENTATONIC[note % PENTATONIC.length] + 12 * Math.floor(note / PENTATONIC.length));
  }

  private schedule(): void {
    if (!this.context || this.context.state !== 'running') return;
    // After a pause the clock can be far behind, so jump ahead instead of playing every missed step at once
    if (this.nextStepAt < this.context.currentTime - 0.3) this.nextStepAt = this.context.currentTime + 0.05;
    while (this.nextStepAt < this.context.currentTime + LOOKAHEAD_SECONDS) {
      if (this.step % STEPS_PER_BAR === 0) this.groove = GROOVES[this.scene];
      this.playStep(this.nextStepAt);
      this.step++;
      this.nextStepAt += STEP_SECONDS;
    }
  }

  private playStep(at: number): void {
    const { roots, scale, kick, snare, hat, taiko, bass, lead, leadVoice = 'triangle', pad } = this.groove;
    const i = this.step % STEPS_PER_BAR;
    const root = roots[Math.floor(this.step / STEPS_PER_BAR) % roots.length];

    if (kick?.[i] === 'x') this.drum(at, 150, 0.2, 0.75);
    if (taiko?.[i] === 'X') this.drum(at, 95, 0.6, 0.9);
    if (taiko?.[i] === 'x') this.drum(at, 140, 0.3, 0.45);
    if (snare?.[i] === 'x') this.hiss(at, 0.13, 1500, this.scene === 'character' ? 0.05 + i * 0.008 : 0.26);
    if (hat?.[i] === 'x') this.hiss(at, 0.035, 8000, 0.09);

    const bassNote = bass?.[i];
    if (bassNote === 'x') this.tone(toFrequency(root - 12), at, 0.16, 'sawtooth', 0.2, false, 500);
    if (bassNote === 'o') this.tone(toFrequency(root), at, 0.12, 'sawtooth', 0.17, false, 700);
    if (bassNote === 'f') this.tone(toFrequency(root - 5), at, 0.14, 'sawtooth', 0.17, false, 600);

    const leadNote = Number(lead?.[i]);
    if (lead && !Number.isNaN(leadNote)) this.tone(toFrequency(root + 24 + scale[leadNote]), at, 0.4, leadVoice, leadVoice === 'triangle' ? 0.17 : 0.045, true);

    if (pad && i === 0) {
      const chord = root === 45 ? [0, 3, 7] : [0, 4, 7];
      chord.forEach((interval) => this.swell(toFrequency(root + 12 + interval), at, STEP_SECONDS * STEPS_PER_BAR));
    }

    if (this.scene === 'finale' && this.groove === GROOVES.finale && this.yearNotes.length) {
      const note = this.yearNotes[this.yearStep++ % this.yearNotes.length];
      if (note !== null) this.tone(this.getYearPitch(note), at, 0.3, 'triangle', 0.2, true);
    }
  }

  private tone(frequency: number, at: number, duration: number, type: OscillatorType, volume: number, hasEcho: boolean, cutoff = 4000): void {
    if (!this.context || !this.master || !this.echo) return;
    const oscillator = this.context.createOscillator();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(filter).connect(gain).connect(this.master);
    if (hasEcho) gain.connect(this.echo);
    oscillator.start(at);
    oscillator.stop(at + duration + 0.02);
  }

  private swell(frequency: number, at: number, duration: number): void {
    if (!this.context || !this.master) return;
    for (const detune of [-7, 7]) {
      const oscillator = this.context.createOscillator();
      const filter = this.context.createBiquadFilter();
      const gain = this.context.createGain();
      oscillator.type = 'sawtooth';
      oscillator.frequency.value = frequency;
      oscillator.detune.value = detune;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(350, at);
      filter.frequency.linearRampToValueAtTime(1100, at + duration / 2);
      filter.frequency.linearRampToValueAtTime(350, at + duration);
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.035, at + 0.25);
      gain.gain.linearRampToValueAtTime(0, at + duration + 0.2);
      oscillator.connect(filter).connect(gain).connect(this.master);
      oscillator.start(at);
      oscillator.stop(at + duration + 0.25);
    }
  }

  private drum(at: number, frequency: number, duration: number, volume: number): void {
    if (!this.context || !this.master) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.frequency.setValueAtTime(frequency, at);
    oscillator.frequency.exponentialRampToValueAtTime(42, at + duration * 0.7);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(gain).connect(this.master);
    oscillator.start(at);
    oscillator.stop(at + duration);
  }

  private hiss(at: number, duration: number, cutoff: number, volume: number): void {
    if (!this.context || !this.master || !this.noise) return;
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    source.buffer = this.noise;
    source.loop = true;
    filter.type = 'highpass';
    filter.frequency.value = cutoff;
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(at);
    source.stop(at + duration);
  }
}

export const soundtrack = new Soundtrack();
