import { Building2, RotateCw, Trash2, Users } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { stageOf, type Project } from '../../server/project.ts';
import { deleteProject, retry } from './api';
import { clock, headline, needsYou, THINGS } from './crew';
import { meetingOf, NEW_PROJECT, officeOf, useRoute } from './route';
import { useAction } from './useAction';

/** The project's name, one sentence on what is happening, its two rooms, and what to do next. */
export function PageHeader({ project, action }: { project: Project; action?: ReactNode }) {
  const { problem } = project;
  const { inMeeting } = useRoute();
  const deciding = inMeeting && needsYou(project);
  const advice =
    stageOf(project) === 'demo'
      ? `Open the ${THINGS[project.kind]}, ask for any changes, then approve it.`
      : 'Read the spec, ask for any changes, then approve it.';
  const status = deciding ? advice : headline(project);
  return (
    <header className="page-header">
      <div className="title">
        <h1>{project.name}</h1>
        <p aria-live="polite">{problem ? 'Work is paused.' : status}</p>
      </div>
      <Rooms project={project} inMeeting={inMeeting} />
      {!problem && action}
      <DeleteProject project={project} />
      {problem && <Paused id={project.id} {...problem} />}
    </header>
  );
}

function Rooms({ project, inMeeting }: { project: Project; inMeeting: boolean }) {
  return (
    <nav className="switch" aria-label="Rooms">
      <a href={officeOf(project.id)} aria-current={inMeeting ? undefined : 'page'}>
        <Building2 />
        Office
      </a>
      <a href={meetingOf(project.id)} aria-current={inMeeting ? 'page' : undefined}>
        <Users />
        Meeting
        {needsYou(project) && !inMeeting && (
          <span className="dot">
            <span className="unseen">The team is waiting for you</span>
          </span>
        )}
      </a>
    </nav>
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
      <button
        type="button"
        className="icon-button"
        aria-label="Delete project"
        title="Delete project"
        onClick={() => dialog.current?.showModal()}
      >
        <Trash2 />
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
              <Trash2 />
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

function Paused({ id, message, retryAt }: { id: string } & NonNullable<Project['problem']>) {
  const { busy, error, run } = useAction();
  return (
    <div className="notice" role="alert">
      <p>
        {message} {retryAt && `Work continues by itself ${clock(retryAt)}.`} {error}
      </p>
      <button type="button" disabled={busy} onClick={() => run(() => retry(id))}>
        <RotateCw />
        Try again
      </button>
    </div>
  );
}
