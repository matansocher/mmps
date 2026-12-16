import type { Run } from './engine';
import { type Instrument, KIT, label } from './types';

export const COLORS = ['#61ebd2', '#ffcc5e', '#ff795c', '#86bbff', '#ee94ff'];
const ink = '#11141d';
const paper = '#fff4de';
export function stage(canvas: HTMLCanvasElement, keys: string[], beats: number[], speed: number, spectrum: AnalyserNode, instrument: Instrument) {
  const drums = instrument === 'Drums';
  const piano = instrument === 'Piano';
  const guitar = instrument === 'Guitar';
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
      target = h * (piano ? 0.75 : drums ? 0.79 : 0.82);
    const size = Math.min(w * 0.86, h * 1.1, lanes * (drums ? 185 : 160));
    const top = piano ? 0.5 : drums ? 0.32 : 0.115;
    const half = (y: number) => size * (top + ((0.5 - top) * (y - horizon)) / (target - horizon));
    // Lane zero sits under the left index finger, on the right.
    const x = (i: number, y: number) => half(y) * (1 - (i * 2) / lanes);
    const yAt = (t: number) => {
      const f = (t - time) / (1.72 * Math.sqrt(speed));
      return horizon + ((target - horizon) * (1 - f)) / (1 + (piano ? 0 : drums ? 0.32 : 0.93) * f);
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
    const bottom = guitar ? h : target;
    for (let i = 0; i < lanes; i++) {
      const color = COLORS[i];
      const gap = piano ? 1 : drums ? 4 : 0;
      const track = (fill: string) => shape(fill, x(i, horizon) - gap, horizon, x(i + 1, horizon) + gap, horizon, x(i + 1, bottom) + gap, bottom, x(i, bottom) - gap, bottom);
      track(guitar ? (i % 2 ? '#38252a' : '#432c2d') : '#11141dec');
      if (drums) track(color + '10');
      if (run.down.has(i)) track(color + '36');
    }
    if (guitar)
      for (let i = 0; i <= lanes; i++) {
        const width = i === 0 || i === lanes ? 4 : 1;
        shape(width > 1 ? '#ffad82' : '#616478', x(i, horizon), horizon, x(i, horizon) + 1, horizon, x(i, h) + width, h, x(i, h) - width, h);
      }
    for (let i = Math.max(0, beat - 2); i < beats.length && beats[i] < time + 1.8; i++) {
      const y = yAt(beats[i]);
      if (y < horizon || y > h || beats[i] < time - 0.3) continue;
      if (!guitar) {
        if (y > target) continue;
        ctx.fillStyle = i % 4 ? '#ffffff32' : '#ffffff78';
        for (let j = 0; j < lanes; j++) ctx.fillRect(x(j + 0.5, y) - 6, y, 12, 2);
      } else {
        ctx.fillStyle = '#b39b8a';
        ctx.fillRect(-half(y), y, 2 * half(y), 3);
        if (i % 4 === 0) {
          ctx.fillStyle = paper;
          ctx.beginPath();
          ctx.arc(0, y - 10, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    if (guitar)
      for (let i = 0; i < lanes; i++) {
        const cx = (y: number) => x(i + 0.5, y);
        shape('#f8dbac', cx(horizon) - 0.5, horizon, cx(horizon) + 0.5, horizon, cx(h) + 2, h, cx(h) - 2, h);
      }
    const unit = size / lanes;
    const thickness = Math.min(32, h * (piano ? 0.025 : 0.042), unit * 0.34);
    function pad(i: number, y: number, outline: boolean) {
      const color = COLORS[i],
        cx = x(i + 0.5, y),
        width = (half(y) * 1.55) / lanes;
      const depth = thickness * Math.sqrt((2 * half(y)) / size);
      const active = outline && run.down.has(i);
      if (piano) {
        if (!outline) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.roundRect(cx - width / 2, y - depth, width, depth, 5);
          ctx.fill();
          ctx.fillStyle = paper;
          ctx.fillRect(cx - width / 2 + 4, y - 4, width - 8, 3);
          return;
        }
        const height = h * 0.176;
        const ivory = ctx.createLinearGradient(0, target, 0, target + height);
        ivory.addColorStop(0, active ? color : '#b4ac9e');
        ivory.addColorStop(0.8, active ? color : paper);
        ivory.addColorStop(1, active ? paper : '#ddd4c6');
        ctx.fillStyle = '#80776b';
        ctx.fillRect(cx - unit / 2 + 2, target, unit - 4, height + 6);
        ctx.fillStyle = ivory;
        ctx.fillRect(cx - unit / 2 + 2, target, unit - 4, height + (active ? 5 : 0));
        ctx.fillStyle = color;
        ctx.fillRect(cx - unit / 2 + 2, target, unit - 4, 6);
        return;
      }
      if (drums) {
        const radius = width * (outline ? 0.59 : 0.37);
        const cymbal = i === 2 || i === 4;
        const press = active ? 4 : 0;
        const ry = Math.min(radius * (outline ? 0.51 : 0.31), h * (outline ? 0.052 : 0.024));
        ctx.save();
        ctx.translate(cx, y + press);
        function disc(scale: number, offset: number, fill: string | CanvasGradient) {
          ctx.beginPath();
          ctx.ellipse(0, offset, radius * scale, ry * scale, 0, 0, 2 * Math.PI);
          ctx.fillStyle = fill;
          ctx.fill();
        }
        const metal = ctx.createLinearGradient(-radius, 0, radius, 0);
        const stops = cymbal ? ['#975918', '#fff0a6', '#bc7628', '#ffda7a', '#794014'] : ['#43485c', '#f5f6fa', '#5f6674', '#d9e0ec', '#35394d'];
        stops.forEach((stop, j) => metal.addColorStop(j / 4, stop));
        if (outline) {
          const shell = cymbal ? 7 : ry * 0.56;
          disc(1.02, shell + 4, ink);
          disc(1, shell, metal);
          if (!cymbal) {
            disc(0.98, shell - 4, ink);
            disc(0.97, shell - 7, color + '80');
            for (const u of [-0.79, -0.37, 0.37, 0.79]) {
              ctx.fillStyle = metal;
              ctx.fillRect(radius * u - 3, ry * Math.sqrt(1 - u * u) - 2, 6, shell);
            }
          }
          disc(1, 0, metal);
          disc(0.93, 0, ink);
          disc(0.88, 0, color);
          disc(0.79, 0, active ? paper : ink);
          if (cymbal) {
            for (const scale of [0.72, 0.65, 0.58]) {
              disc(scale, 0, '#b89056');
              disc(scale - 0.024, 0, active ? paper : ink);
            }
          }
          ctx.fillStyle = color;
          ctx.font = `700 ${Math.min(16, unit * 0.18, h * 0.022)}px system-ui`;
          ctx.fillText(KIT[i].toUpperCase(), 0, h * 0.122 - press);
        } else {
          disc(1.04, 5, ink);
          disc(1, 3, metal);
          disc(1, 0, ink);
          disc(0.93, 0, color);
          disc(0.72, 0, paper);
          disc(0.62, 1, color);
          if (cymbal) disc(0.28, -2, metal);
        }
        ctx.restore();
        return;
      }
      const cap = ctx.createLinearGradient(0, y - depth / 2, 0, y + depth / 2);
      cap.addColorStop(0, paper);
      cap.addColorStop(0.24, color);
      cap.addColorStop(1, active ? paper : color + 'af');
      ctx.beginPath();
      ctx.roundRect(cx - width / 2, y - depth / 2 + 4, width, depth, depth * 0.48);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(cx - width / 2, y - depth / 2, width, depth, depth * 0.48);
      ctx.fillStyle = outline && !active ? ink : cap;
      ctx.fill();
      ctx.strokeStyle = outline ? color : ink;
      ctx.lineWidth = outline ? 3 : 2;
      ctx.stroke();
      ctx.fillStyle = outline ? color : paper;
      ctx.fillRect(cx - width * 0.26, y - depth * 0.29, width * 0.52, 2);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = paper;
    if (!drums) ctx.fillRect(-size / 2, target - 1, size, 2);
    for (let i = 0; i < lanes; i++) pad(i, target, true);
    if (piano) {
      for (let i = 1; i < lanes; i++) {
        if (lanes - i === 3) continue;
        const left = x(i, target) - 0.18 * unit;
        ctx.fillStyle = '#080a10';
        ctx.fillRect(left, target + 6, 0.36 * unit, h * 0.083);
        ctx.fillStyle = '#363944';
        ctx.fillRect(left + 4, target + 6, 0.36 * unit - 8, h * 0.072);
      }
    }
    let last = run.index;
    while (last < run.notes.length && run.notes[last].time < time + 1.72 * Math.sqrt(speed)) last++;
    for (let n = last - 1; n >= run.index - 1; n--) {
      const note = n < run.index ? run.hold : run.notes[n];
      if (!note) continue;
      const y = note === run.hold ? target : yAt(note.time);
      const end = Math.max(horizon, yAt(note.time + note.duration));
      if (note.lanes.length > 1) {
        ctx.fillStyle = paper;
        ctx.fillRect(x(note.lanes[0] + 0.5, y), y - 2 - (piano ? thickness / 2 : 0), x(note.lanes[1] + 0.5, y) - x(note.lanes[0] + 0.5, y), 4);
      }
      for (const i of note.lanes) {
        if (note.duration && end < y) {
          shape(COLORS[i] + 'b0', x(i + 0.36, y), y, x(i + 0.64, y), y, x(i + 0.64, end), end, x(i + 0.36, end), end);
          shape(paper, x(i + 0.48, y), y, x(i + 0.52, y), y, x(i + 0.52, end), end, x(i + 0.48, end), end);
        }
        pad(i, y, false);
      }
    }
    // Draw the bindings last so incoming strikes never hide a key.
    for (let i = 0; i < lanes; i++) {
      const key = label(keys[i]);
      const cx = x(i + 0.5, target);
      const y = target + (piano ? h * 0.15 : drums ? Math.min(h * 0.015, unit * 0.08) : thickness + 22);
      ctx.font = `800 ${Math.min(drums ? 36 : 30, unit * 0.34, h * 0.047)}px "Barlow Condensed",sans-serif`;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      if (!piano) ctx.strokeText(key, cx, y, unit * 0.55);
      ctx.fillStyle = piano ? ink : paper;
      ctx.fillText(key, cx, y, unit * 0.55);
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
