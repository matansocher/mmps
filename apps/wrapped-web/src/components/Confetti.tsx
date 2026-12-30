import { useMemo, useRef } from 'react';
import { useFrame } from '../lib/hooks';

const COLORS = ['#ff4b1f', '#ffd400', '#1fb57a', '#4aa8ff', '#ffffff'];
const PIECES = 130;
const GRAVITY = 620;

export function Confetti() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pieces = useMemo(
    () =>
      Array.from({ length: PIECES }, (_, i) => ({
        side: i % 2,
        speedX: 80 + Math.random() * 420,
        speedY: -500 - Math.random() * 620,
        size: 7 + Math.random() * 9,
        spin: Math.random() * 12 - 6,
        color: COLORS[i % COLORS.length],
      })),
    [],
  );

  useFrame((seconds) => {
    const element = canvas.current;
    const ctx = element?.getContext('2d');
    if (!element || !ctx) return;
    if (element.width !== element.clientWidth) {
      element.width = element.clientWidth;
      element.height = element.clientHeight;
    }
    ctx.clearRect(0, 0, element.width, element.height);
    for (const { side, speedX, speedY, size, spin, color } of pieces) {
      const y = element.height * 0.75 + speedY * seconds + (GRAVITY * seconds ** 2) / 2;
      if (y > element.height + 20) continue;
      ctx.save();
      ctx.translate(side ? element.width - speedX * seconds : speedX * seconds, y);
      ctx.rotate(spin * seconds);
      ctx.scale(1, Math.cos(spin * seconds * 2));
      ctx.fillStyle = color;
      ctx.fillRect(-size / 2, -size / 3, size, size / 1.5);
      ctx.restore();
    }
  });

  return <canvas ref={canvas} className="confetti" aria-hidden="true" />;
}
