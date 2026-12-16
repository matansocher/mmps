import type { Run } from './engine';
import { label } from './types';

export const COLORS = ['#61ebd2', '#ffcc5e', '#ff795c', '#86bbff', '#ee94ff'];
const ink = '#11141d';
const paper = '#fff4de';
export function stage(canvas: HTMLCanvasElement, keys: string[], beats: number[], speed: number, spectrum: AnalyserNode) {
  const ctx = canvas.getContext('2d')!;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lanes = keys.length;
  const bins = new Uint8Array(spectrum.frequencyBinCount);
  let beat = 0;
  function shape(fill: string, ...points: number[]) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    ctx.fill();
  }
  return (run: Run, time: number, count: number) => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      dpr = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, (w / 2) * dpr, 0);
    while (beat < beats.length && beats[beat] <= time) beat++;
    const pulse = reduced ? 0 : Math.max(0, 1 - ((time - (beats[beat - 1] ?? -1)) / speed) * 4);
    const flash = Math.max(0, 1 - ((time - run.judgedAt) / speed) * 3);
    const horizon = h * 0.26,
      target = h * 0.82;
    const size = Math.min(w * 0.82, h * 1.04, lanes * 160);
    const half = (y: number) => size * (0.115 + (0.385 * (y - horizon)) / (target - horizon));
    const x = (i: number, y: number) => half(y) * ((i * 2) / lanes - 1);
    const yAt = (t: number) => {
      const f = (t - time) / (1.72 * Math.sqrt(speed));
      return horizon + ((target - horizon) * (1 - f)) / (1 + 0.93 * f);
    };
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#10121f');
    sky.addColorStop(0.23, '#833747');
    sky.addColorStop(0.31, '#ff8551');
    sky.addColorStop(0.55, '#261e32');
    sky.addColorStop(1, '#0e111a');
    ctx.fillStyle = sky;
    ctx.fillRect(-w / 2, 0, w, h);
    const r = h * (0.102 + pulse * 0.004);
    ctx.fillStyle = '#ffbf70';
    ctx.beginPath();
    ctx.arc(0, horizon - r * 0.32, r, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 6; i++) ctx.fillRect(-r, horizon + i * 5, 2 * r, 2);
    if (!reduced) spectrum.getByteFrequencyData(bins);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      for (let j = 0; j < 3; j++) {
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let i = 0; i <= w / 2 + 6; i += 5) {
          const t = i / h;
          const wave = Math.sin(32 * t + j * 5) + 0.48 * Math.sin(t * 78) + 0.16 * Math.sin(t * 213 + side);
          ctx.lineTo(i, horizon + h * (0.073 + j * 0.075) - Math.min(t, 0.9) * h * (0.18 + 0.083 * wave + side * 0.018));
        }
        ctx.lineTo(w / 2 + 6, h);
        ctx.fillStyle = ['#753245', '#412337', '#121520'][j];
        ctx.fill();
      }
      for (let i = 0; i < 64; i++) {
        const t = i / 64;
        const energy = bins[Math.floor(2 ** (t * 6) - 1)] / 255;
        const height = h * (0.014 + (reduced ? 0.08 * (0.7 + 0.3 * Math.sin(i * 2.1)) : energy * (0.105 + 0.05 * pulse + 0.014 * run.multiplier)));
        const base = h * (0.35 + t * 0.38);
        ctx.fillStyle = i % 4 === 0 ? '#ff8960' : '#8c4552';
        ctx.fillRect(size * 0.14 + t * w * 0.5, base - height, Math.max(2, w / 200), height);
      }
      ctx.restore();
    }
    for (let i = 0; i < lanes; i++) {
      const color = COLORS[i];
      shape(i % 2 ? '#202435' : '#1a1e2c', x(i, horizon), horizon, x(i + 1, horizon), horizon, x(i + 1, h), h, x(i, h), h);
      if (run.down.has(i)) shape(color + '36', x(i, horizon), horizon, x(i + 1, horizon), horizon, x(i + 1, h), h, x(i, h), h);
    }
    for (let i = 0; i <= lanes; i++) {
      const width = i === 0 || i === lanes ? 4 : 1;
      shape(width > 1 ? '#ffad82' : '#616478', x(i, horizon), horizon, x(i, horizon) + 1, horizon, x(i, h) + width, h, x(i, h) - width, h);
    }
    for (let i = Math.max(0, beat - 2); i < beats.length && beats[i] < time + 1.8; i++) {
      const y = yAt(beats[i]);
      if (y < horizon || y > h || beats[i] < time - 0.3) continue;
      ctx.fillStyle = i % 4 ? '#ffffff26' : '#ffffff58';
      ctx.fillRect(-half(y), y, 2 * half(y), i % 4 ? 1 : 2);
    }
    const unit = size / lanes;
    const thickness = Math.min(32, h * 0.042, unit * 0.34);
    function pad(i: number, y: number, outline: boolean) {
      const color = COLORS[i],
        cx = x(i + 0.5, y),
        width = (half(y) * 1.55) / lanes;
      const depth = thickness * Math.sqrt((2 * half(y)) / size);
      const active = outline && run.down.has(i);
      ctx.beginPath();
      ctx.roundRect(cx - width / 2, y - depth / 2, width, depth, depth * 0.3);
      ctx.fillStyle = outline && !active ? ink : active ? paper : color;
      ctx.fill();
      ctx.strokeStyle = outline ? color : ink;
      ctx.lineWidth = outline ? 3 : 2;
      ctx.stroke();
      ctx.fillStyle = outline ? color : paper;
      ctx.fillRect(cx - width * 0.34, y - depth * 0.32, width * 0.68, 2);
      if (outline) {
        ctx.font = `800 ${Math.min(28, unit * 0.34)}px system-ui`;
        ctx.fillStyle = paper;
        ctx.fillText(label(keys[i]), cx, y + thickness + 22);
      }
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = paper;
    ctx.fillRect(-size / 2, target - 1, size, 2);
    for (let i = 0; i < lanes; i++) pad(i, target, true);
    let last = run.index;
    while (last < run.notes.length && run.notes[last].time < time + 1.72 * Math.sqrt(speed)) last++;
    for (let n = last - 1; n >= run.index - 1; n--) {
      const note = n < run.index ? run.hold : run.notes[n];
      if (!note) continue;
      const y = note === run.hold ? target : yAt(note.time);
      const end = Math.max(horizon, yAt(note.time + note.duration));
      if (note.lanes.length > 1) {
        ctx.fillStyle = paper;
        ctx.fillRect(x(note.lanes[0] + 0.5, y), y - 2, x(note.lanes[1] + 0.5, y) - x(note.lanes[0] + 0.5, y), 4);
      }
      for (const i of note.lanes) {
        if (note.duration && end < y) {
          shape(COLORS[i] + 'b0', x(i + 0.36, y), y, x(i + 0.64, y), y, x(i + 0.64, end), end, x(i + 0.36, end), end);
          shape(paper, x(i + 0.48, y), y, x(i + 0.52, y), y, x(i + 0.52, end), end, x(i + 0.48, end), end);
        }
        pad(i, y, false);
      }
    }
    if (flash > 0) {
      ctx.globalAlpha = Math.min(1, flash * 2);
      ctx.fillStyle = run.streak ? paper : '#ff826c';
      ctx.font = `800 ${Math.min(42, h * 0.055)}px "Barlow Condensed",sans-serif`;
      ctx.fillText(run.feedback.toUpperCase(), 0, h * 0.105 - (reduced ? 0 : 10 * (1 - flash)));
      if (run.streak && !reduced) {
        for (const lane of run.notes[run.index - 1].lanes) {
          for (let j = 0; j < 12; j++) ctx.fillRect(x(lane + 0.5, target) + Math.sin(j * 7) * unit * 0.45 * (1 - flash), target - 10 - (1 - flash) * (35 + j * 8), 3, 6);
        }
      }
      ctx.globalAlpha = 1;
    }
    if (count > 0) {
      ctx.fillStyle = ink;
      ctx.font = `800 ${h * 0.115}px "Barlow Condensed",sans-serif`;
      ctx.fillText(String(count), 0, horizon);
    }
  };
}
