import { useRef, useState } from 'react';
import { CREWS, type RoleId } from '../../server/crews.ts';
import type { Project } from '../../server/project.ts';
import { deleteProject } from './api';
import { PixelCanvas } from './art/PixelCanvas';
import { drawRoom, ROOM_HEIGHT } from './art/rooms';
import { lookAt, NAMES, needsYou } from './crew';
import { PageHeader } from './PageHeader';
import { meetingOf, NEW_PROJECT } from './route';
import { useAction } from './useAction';

export function Office({ project }: { project: Project }) {
  const [selected, setSelected] = useState<RoleId | null>(null);
  const join = (
    <a className="button" href={meetingOf(project.id)}>
      Join the meeting
    </a>
  );
  const { roles } = CREWS[project.kind];
  return (
    <>
      <PageHeader project={project} action={needsYou(project) && join} />
      <ul className={roles.length % 3 === 0 ? 'rooms by-three' : 'rooms'}>
        {roles.map((id, i) => {
          const { mood, doing } = lookAt(project, id);
          return (
            <li key={id}>
              <button type="button" className={`room ${mood}`} onClick={() => setSelected(id)}>
                <PixelCanvas
                  scale={(width) => (width < 260 ? 3 : 4)}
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
      <DeleteProject project={project} />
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
        <form method="dialog">
          <button type="submit">Close</button>
        </form>
      </div>
    </dialog>
  );
}

function DeleteProject({ project }: { project: Project }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { busy, error, run } = useAction();
  const remove = () =>
    run(async () => {
      await deleteProject(project.id);
      location.hash = NEW_PROJECT;
    });
  return (
    <>
      <button type="button" className="plain" onClick={() => dialog.current?.showModal()}>
        Delete project
      </button>
      <dialog ref={dialog} aria-labelledby="delete-title">
        <div className="dialog-body">
          <h2 id="delete-title">Delete {project.name}?</h2>
          <p>
            The project disappears from the factory.
            {project.folder && ' Files already saved on your PC stay there.'}
          </p>
          {error && <p className="notice" role="alert">{error}</p>}
          <div className="actions">
            <button type="button" disabled={busy} onClick={remove}>
              Delete
            </button>
            <button type="button" className="second" onClick={() => dialog.current?.close()}>
              Keep it
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
