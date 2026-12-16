export function tone(ctx: AudioContext, hz: number, volume: number, length: number, start = ctx.currentTime, end = hz) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(hz, start);
  osc.frequency.exponentialRampToValueAtTime(end, start + length);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.00001, start + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + length);
  return osc;
}

export function cue(ctx: AudioContext, volume: number, grade: number) {
  const gain = volume / 100;
  if (!gain) return;
  if (!grade) tone(ctx, 142, gain * 0.18, 0.14, ctx.currentTime, 48);
  else {
    tone(ctx, grade === 2 ? 880 : 660, gain * 0.095, 0.095, ctx.currentTime, grade === 2 ? 1320 : 880);
    tone(ctx, 230, gain * 0.15, 0.07, ctx.currentTime, 82);
  }
}

export function pianoHit(ctx: AudioContext, volume: number, pitches: number[], speed: number, duration: number) {
  if (!volume) return;
  const level = (volume * 0.0012) / Math.sqrt(pitches.length);
  const now = ctx.currentTime;
  for (const pitch of pitches) {
    const hz = 440 * 2 ** ((pitch - 69) / 12) * speed;
    tone(ctx, hz, level, Math.min(1.6, 0.58 + duration / speed), now);
    tone(ctx, hz * 2.002, level * 0.44, 0.36, now);
    tone(ctx, hz * 3.008, level * 0.21, 0.19, now);
    tone(ctx, hz * 5.03, level * 0.09, 0.055, now);
  }
}

export function drumKit(ctx: AudioContext, volume: number) {
  const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.45), ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return (lane: number) => {
    if (!volume) return;
    const now = ctx.currentTime;
    const level = volume / 100;
    if (lane === 0 || lane === 3) {
      const kick = lane === 0;
      tone(ctx, kick ? 155 : 285, level * 0.42, 0.22, now, kick ? 44 : 110);
      tone(ctx, 740, level * 0.07, 0.026, now, 105);
      return;
    }
    const snare = lane === 1;
    const tail = snare ? 0.16 : lane === 2 ? 0.065 : 0.44;
    if (snare) tone(ctx, 236, level * 0.21, 0.12, now, 172);
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = snare ? 1250 : lane === 2 ? 7500 : 4200;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level * (snare ? 0.24 : 0.14), now);
    gain.gain.exponentialRampToValueAtTime(0.00001, now + tail);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(now, 0, tail);
  };
}
