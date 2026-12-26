import { Users, X } from 'lucide-react';
import { useState } from 'react';
import { CREWS, type RoleId } from '../../server/crews.ts';
import type { Project } from '../../server/project.ts';
import { PixelCanvas } from './art/PixelCanvas';
import { drawRoom, ROOM_HEIGHT } from './art/rooms';
import { lookAt, NAMES, needsYou } from './crew';
import { PageHeader } from './PageHeader';
import { meetingOf } from './route';

/** Small enough for the whole crew to fit on one screen. */
function pixelSize(width: number) {
  if (width < 185) return 2;
  return width < 340 ? 3 : 4;
}

export function Office({ project }: { project: Project }) {
  const [selected, setSelected] = useState<RoleId | null>(null);
  const join = (
    <a className="button" href={meetingOf(project.id)}>
      <Users />
      Join the meeting
    </a>
  );
  const { roles } = CREWS[project.kind];
  return (
    <>
      <PageHeader project={project} action={needsYou(project) && join} />
      <ul className={`rooms of-${roles.length}`}>
        {roles.map((id, i) => {
          const { mood, doing } = lookAt(project, id);
          return (
            <li key={id}>
              <button type="button" className={`room ${mood}`} onClick={() => setSelected(id)}>
                <PixelCanvas
                  scale={pixelSize}
                  height={ROOM_HEIGHT}
                  draw={(r, w, t) => drawRoom(r, w, t + i * 5, id, mood)}
                />
                <span className="caption">
                  <b>{NAMES[id]}</b>
                  <span>{doing}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {selected && <WorkerDialog project={project} id={selected} onClose={() => setSelected(null)} />}
    </>
  );
}

const openOnMount = (dialog: HTMLDialogElement | null) => {
  if (dialog && !dialog.open) dialog.showModal();
};

function WorkerDialog({ project, id, onClose }: { project: Project; id: RoleId; onClose: () => void }) {
  const { mood, doing, log } = lookAt(project, id);
  return (
    <dialog ref={openOnMount} onClose={onClose} aria-labelledby="worker-name">
      <form method="dialog" className="close">
        <button type="submit" className="icon-button" aria-label="Close">
          <X />
        </button>
      </form>
      <PixelCanvas scale={5} height={ROOM_HEIGHT} draw={(r, w, t) => drawRoom(r, w, t, id, mood)} />
      <div className="dialog-body">
        <h2 id="worker-name">{NAMES[id]}</h2>
        <p>{doing}</p>
        {log.length > 1 && (
          <>
            <h3>What they did</h3>
            <ol className="log">
              {log.map((entry, i) => (
                // oxlint-disable-next-line react/no-array-index-key -- the log only grows at the end
                <li key={i}>{entry}</li>
              ))}
            </ol>
          </>
        )}
      </div>
    </dialog>
  );
}
