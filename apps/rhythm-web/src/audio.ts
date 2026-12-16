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
