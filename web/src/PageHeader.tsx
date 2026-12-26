import type { ReactNode } from 'react';
import { stageOf, type Project } from '../../server/project.ts';
import { retry } from './api';
import { clock, headline, needsYou, THINGS } from './crew';
import { useRoute } from './route';
import { useAction } from './useAction';

/** The project's name, one sentence on what is happening, and the one thing to do next. */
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
      <div>
        <h1>{project.name}</h1>
        <p aria-live="polite">{problem ? 'Work is paused.' : status}</p>
      </div>
      {!problem && action}
      {problem && <Paused id={project.id} {...problem} />}
    </header>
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
        Try again
      </button>
    </div>
  );
}
