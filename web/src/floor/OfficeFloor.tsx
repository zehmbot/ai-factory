import { OctagonX, Users } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import { CREWS, type RoleId } from '../../../server/crews.ts';
import { guestsOf, isMeeting, type Project } from '../../../server/project.ts';
import { lookAt, NAMES, needsYou, SEAT_NAMES, WHY_STOPPED, type Mood } from '../crew';
import { meetingOf } from '../route';
import { GoesOn } from '../Stopped';
import { isDark } from '../theme';
import { TimeLeft } from '../TimeLeft';
import { badge } from './badge';
import { CORNER } from './desks';
import { OfficeScene, PICTURE, projectToPicture, type Situation } from './office-scene';
import { cornerOf, TABLE, tableStart } from './plan';

const FRAME_MS = 130;
const STILL_FRAME = 42;
/** Smaller than this, the office scrolls sideways instead of shrinking. */
const SMALLEST_PIXEL = 2;

const situationOf = (project: Project): Situation => ({
  guests: isMeeting(project) ? guestsOf(project) : [],
  moods: Object.fromEntries(
    CREWS[project.kind].roles.map((id) => [id, lookAt(project, id).mood]),
  ) as Record<RoleId, Mood>,
});

const at = (x: number, y: number, z: number, pixel: number): CSSProperties => {
  const { left, top } = projectToPicture(x, y, z);
  return { left: left * pixel, top: top * pixel };
};

type Props = { project: Project; selected: RoleId | null; onSelect: (id: RoleId) => void };

/** One office for the whole crew, seen from above. */
export function OfficeFloor({ project, selected, onSelect }: Props) {
  const { kind } = project;
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const situation = useRef(situationOf(project));
  const [pixel, setPixel] = useState(0);

  useEffect(() => {
    situation.current = situationOf(project);
  });

  useEffect(() => {
    const context = canvas.current!.getContext('2d')!;
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const scene = new OfficeScene(kind, situation.current);
    function paint() {
      if (document.hidden) return;
      scene.situation = situation.current;
      if (calm.matches) scene.settle();
      const t = calm.matches ? STILL_FRAME : Math.floor(Date.now() / FRAME_MS) % 100_000;
      context.putImageData(scene.draw(t, isDark()), 0, 0);
    }
    paint();
    const timer = setInterval(paint, FRAME_MS);
    return () => clearInterval(timer);
  }, [kind]);

  useEffect(() => {
    const box = stage.current!;
    const size = new ResizeObserver(() => {
      const room = Math.min(box.clientWidth / PICTURE.width, box.clientHeight / PICTURE.height);
      const whole = Math.floor(room * devicePixelRatio) / devicePixelRatio;
      setPixel(Math.max(SMALLEST_PIXEL, whole));
      box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2;
    });
    size.observe(box);
    return () => size.disconnect();
  }, []);

  const middle = tableStart(kind) + TABLE.length / 2;
  return (
    <div ref={stage} className="grid h-full content-center justify-center-safe overflow-x-auto overflow-y-hidden">
      <div className="relative" style={{ width: PICTURE.width * pixel, height: PICTURE.height * pixel }}>
        <canvas ref={canvas} width={PICTURE.width} height={PICTURE.height} aria-hidden="true" className="size-full" />
        <ul>
          {CREWS[kind].roles.map((id) => (
            <Corner
              key={id}
              project={project}
              id={id}
              pixel={pixel}
              isSelected={id === selected}
              onSelect={() => onSelect(id)}
            />
          ))}
        </ul>
        <a className="absolute z-1 flex -translate-1/2 items-center gap-1.5 border bg-background px-2.5 py-1 text-xs font-medium shadow-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 [&>svg]:size-4 [&>svg]:text-clawd" href={meetingOf(project.id)} style={at(middle, 0, TABLE.z + TABLE.depth + 5, pixel)}>
          <Users />
          Meeting table
          {needsYou(project) && <span className="sr-only">The team is waiting for you</span>}
        </a>
      </div>
    </div>
  );
}

type CornerProps = { project: Project; id: RoleId; pixel: number; isSelected: boolean; onSelect: () => void };

function Corner({ project, id, pixel, isSelected, onSelect }: CornerProps) {
  const { mood, doing, pace, stop } = lookAt(project, id);
  const { x, z } = cornerOf(project.kind, id);
  const speaks = mood === 'working' || mood === 'stuck';
  return (
    <li>
      {speaks && (
        <p
          className={cn(
            'pointer-events-none absolute z-2 w-max max-w-56 -translate-x-1/2 -translate-y-full border-2 border-foreground bg-background px-2.5 py-1.5 text-xs leading-snug font-medium',
            'after:absolute after:top-full after:left-1/2 after:size-1.5 after:-translate-x-1/2 after:bg-foreground',
            mood === 'stuck' && 'border-destructive after:bg-destructive',
          )}
          style={at(x + 20, 26, z + 14, pixel)}>
          {stop && (
            <span className="flex items-center gap-1.5 font-semibold text-destructive">
              <OctagonX className="size-3.5 shrink-0" />
              Stopped
            </span>
          )}
          <span className="line-clamp-2 wrap-anywhere">{stop ? WHY_STOPPED[stop.reason] : doing}</span>
          {stop && (
            <span className="block font-normal text-muted-foreground">
              <GoesOn stop={stop} />
            </span>
          )}
          {pace && (
            <span className="block font-normal text-muted-foreground">
              <TimeLeft pace={pace} />
            </span>
          )}
        </p>
      )}
      <button
        type="button"
        className="peer absolute -translate-1/2 cursor-pointer outline-none"
        aria-pressed={isSelected}
        aria-label={`${NAMES[id]}: ${doing}`}
        style={{ ...at(x + CORNER / 2, 11, z + CORNER / 2 + 2, pixel), width: 38 * pixel, height: 42 * pixel }}
        onClick={onSelect}
      />
      <span
        className={cn(
          badge(mood),
          'peer-hover:bg-primary peer-hover:ring-3 peer-hover:ring-primary/40 peer-focus-visible:bg-primary peer-focus-visible:ring-3 peer-focus-visible:ring-primary/40',
          isSelected && 'ring-3 ring-primary/40',
          isSelected && mood !== 'stuck' && 'bg-primary',
        )}
        aria-hidden="true" style={at(x + CORNER / 2, 0, z + CORNER, pixel)}>
        {SEAT_NAMES[id]}
      </span>
    </li>
  );
}
