import { useEffect, useRef } from 'react';
import type { Rect } from './pixels';

const FRAME_MS = 130;
const STILL_FRAME = 42;

type Props = {
  /** Screen pixels per art pixel. A function picks it from the available width. */
  scale: number | ((width: number) => number);
  height: number;
  label?: string;
  draw: (r: Rect, width: number, t: number) => void;
};

/** Pixel art that fills its parent's width, with every art pixel a whole number of screen pixels. */
export function PixelCanvas({ scale, height, label, draw }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ scale, draw });

  useEffect(() => {
    latest.current = { scale, draw };
  });

  useEffect(() => {
    const canvas = canvasRef.current!;
    const context = canvas.getContext('2d')!;
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const r: Rect = (x, y, w, h, color) => {
      context.fillStyle = color;
      context.fillRect(Math.floor(x), Math.floor(y), w, h);
    };

    function paint() {
      const available = canvas.parentElement!.clientWidth;
      if (!available || document.hidden) return;
      const { scale: s, draw: drawFrame } = latest.current;
      const wanted = typeof s === 'function' ? s(available) : s;
      const pixel = Math.max(1, Math.round(wanted * devicePixelRatio)) / devicePixelRatio;
      const width = Math.ceil(available / pixel);
      if (canvas.width !== width) canvas.width = width;
      canvas.style.width = `${width * pixel}px`;
      canvas.style.height = `${height * pixel}px`;
      context.clearRect(0, 0, width, height);
      drawFrame(r, width, calm.matches ? STILL_FRAME : Math.floor(Date.now() / FRAME_MS) % 100_000);
    }

    paint();
    const timer = setInterval(paint, FRAME_MS);
    const resize = new ResizeObserver(paint);
    resize.observe(canvas.parentElement!);
    return () => {
      clearInterval(timer);
      resize.disconnect();
    };
  }, [height]);

  return (
    <span className="block w-full overflow-hidden">
      <canvas ref={canvasRef} height={height} role={label ? 'img' : 'presentation'} aria-label={label} />
    </span>
  );
}
