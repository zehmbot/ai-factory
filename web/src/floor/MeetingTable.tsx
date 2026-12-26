import { useEffect, useRef, useState } from 'react';
import { guestsOf, hasUnread, isMeeting, type Project } from '../../../server/project.ts';
import type { Seat } from '../../../server/crews.ts';
import { SEAT_NAMES } from '../crew';
import { isDark } from '../theme';
import { badge } from './badge';
import { MEETING_HEIGHT, MeetingScene, namePlace, type Meeting } from './meeting-scene';

const FRAME_MS = 130;
const STILL_FRAME = 42;
const WIDE = 560;

function meetingOf(project: Project): Meeting {
  const isAnswering = hasUnread(project);
  const answering: Seat = project.approved ? 'cto' : 'pm';
  return {
    seats: [...guestsOf(project), 'you'],
    teamIsHere: isMeeting(project),
    isAnswering,
    speaker: isAnswering ? answering : (project.chat.at(-1)?.who ?? null),
  };
}

/** The team around the table, seen from above like the office. */
export function MeetingTable({ project }: { project: Project }) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const meeting = meetingOf(project);
  const latest = useRef(meeting);
  const [size, setSize] = useState({ width: 0, pixel: 1 });

  useEffect(() => {
    latest.current = meeting;
  });

  useEffect(() => {
    const box = frame.current!;
    const watch = new ResizeObserver(() => {
      const wanted = box.clientWidth > WIDE ? 3 : 2;
      const pixel = Math.round(wanted * devicePixelRatio) / devicePixelRatio;
      setSize({ width: Math.ceil(box.clientWidth / pixel), pixel });
    });
    watch.observe(box);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!size.width) return;
    const context = canvas.current!.getContext('2d')!;
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const scene = new MeetingScene(size.width);
    function paint() {
      if (document.hidden) return;
      const t = calm.matches ? STILL_FRAME : Math.floor(Date.now() / FRAME_MS) % 100_000;
      context.putImageData(scene.draw(t, latest.current, isDark()), 0, 0);
    }
    paint();
    const timer = setInterval(paint, FRAME_MS);
    return () => clearInterval(timer);
  }, [size.width]);

  const { seats, teamIsHere, speaker } = meeting;
  return (
    <div ref={frame} className="relative shrink-0 overflow-hidden" style={{ height: MEETING_HEIGHT * size.pixel }}>
      <canvas
        ref={canvas}
        width={size.width || 1}
        height={MEETING_HEIGHT}
        style={{ width: size.width * size.pixel, height: MEETING_HEIGHT * size.pixel }}
        aria-hidden="true"
      />
      <span className="sr-only">{teamIsHere ? 'Around the table:' : 'Nobody else is here yet.'}</span>
      {seats.map((who, i) => {
        const { left, top } = namePlace(size.width, i, who);
        const mood = who === speaker && teamIsHere ? 'working' : 'done';
        if (who !== 'you' && !teamIsHere) return null;
        return (
          <span key={who} className={badge(mood)} style={{ left: left * size.pixel, top: top * size.pixel }}>
            {SEAT_NAMES[who]}
          </span>
        );
      })}
    </div>
  );
}
