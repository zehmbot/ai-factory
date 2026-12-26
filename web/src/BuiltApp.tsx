import { useState } from 'react';
import { stageOf, type Build, type Project, type RepoChoice } from '../../server/project.ts';
import { appLink, connectRepo, pictureLink, showWindowsGame } from './api';
import { THINGS } from './crew';
import { NO_REPO, RepoField } from './RepoField';
import { Spec } from './Spec';
import { useAction } from './useAction';

/** The app itself once it runs, and how far the work is until then. */
export function BuiltApp({ project }: { project: Project }) {
  const { id, kind, build, folder } = project;
  const stage = stageOf(project);
  const ready = stage === 'demo' || stage === 'done';
  return (
    <>
      {ready && build?.pictureAt && (
        <img className="picture" src={pictureLink(id, build.pictureAt)} alt={`The finished ${THINGS[kind]}`} />
      )}
      {ready && (
        <p className="open-app">
          <a className="button second" href={appLink(id)} target="_blank" rel="noreferrer">
            {kind === 'game' ? 'Play in the browser' : 'Open the app'}
          </a>
          <small>Opens in a new tab. The first time can take a minute.</small>
        </p>
      )}
      {ready && build?.windowsGame && <WindowsGame id={id} />}
      {build ? <Work build={build} ready={ready} /> : <p>The CTO is splitting up the work.</p>}
      {ready && <GitHub project={project} />}
      <details>
        <summary>Approved spec</summary>
        <Spec project={project} />
      </details>
      <p className="saved">
        <small>Saved in {folder}</small>
      </p>
    </>
  );
}

function WindowsGame({ id }: { id: string }) {
  const { busy, error, run } = useAction();
  return (
    <div className="open-app">
      <button type="button" className="second" disabled={busy} onClick={() => run(() => showWindowsGame(id))}>
        Show the Windows game
      </button>
      <small>
        {error || 'Opens its folder, where you can double-click it. It runs directly on your PC, not in Docker.'}
      </small>
    </div>
  );
}

function Work({ build: { tasks, issues }, ready }: { build: Build; ready: boolean }) {
  const now = tasks.find((task) => !task.done);
  const stateOf = (task: (typeof tasks)[number]) => {
    if (task.done) return 'Done';
    return task === now ? 'Now' : 'Next';
  };
  return (
    <>
      {ready && issues.length > 0 && (
        <div className="notice">
          <div>
            <h3>The team couldn’t fix everything</h3>
            <p>Approve it like this, or ask them to try again.</p>
            <ul>
              {issues.map(({ title }) => (
                <li key={title}>{title}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <h3>The work</h3>
      <ol className="work">
        {tasks.map((task, i) => (
          // oxlint-disable-next-line react/no-array-index-key -- tasks are only added at the end
          <li key={i} className={task === now ? 'now' : undefined}>
            <span>{task.kind === 'fix' ? `Fix: ${task.title}` : task.title}</span>
            <b>{stateOf(task)}</b>
          </li>
        ))}
      </ol>
    </>
  );
}

function GitHub({ project: { id, repo } }: { project: Project }) {
  const [choice, setChoice] = useState<RepoChoice>(NO_REPO);
  const { busy, error, run } = useAction();
  if (repo) {
    return (
      <p>
        {repo.pushed ? 'Saved on GitHub at ' : 'Goes to GitHub when you approve it: '}
        <a href={repo.url} target="_blank" rel="noreferrer">
          {repo.url.replace('https://github.com/', '')}
        </a>
      </p>
    );
  }
  return (
    <details>
      <summary>Save it on GitHub</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => connectRepo(id, choice));
        }}
      >
        <RepoField value={choice} onChange={setChoice} />
        {error && <p className="notice" role="alert">{error}</p>}
        <button type="submit" className="second" disabled={busy || !choice.url}>
          {busy ? 'Checking…' : 'Use this repository'}
        </button>
      </form>
    </details>
  );
}
