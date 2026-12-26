import { useEffect, useRef } from 'react';
import type { Energy, Project } from '../../server/project.ts';
import { clock, needsYou, shortStatus } from './crew';
import { meetingOf, NEW_PROJECT, officeOf, SETTINGS } from './route';

type Props = {
  projects: Project[];
  current: Project | undefined;
  inMeeting: boolean;
  inSettings: boolean;
  energy: Energy | null;
};

/** Always visible on wide screens, and behind a Menu button on narrow ones. */
export function Sidebar(props: Props) {
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const close = () => drawer.current?.close();
    addEventListener('hashchange', close);
    return () => removeEventListener('hashchange', close);
  }, []);

  return (
    <>
      <aside className="sidebar">
        <Contents {...props} />
      </aside>
      <header className="topbar">
        <Brand />
        <button type="button" onClick={() => drawer.current?.showModal()}>
          Menu
        </button>
      </header>
      <dialog ref={drawer} className="sidebar drawer" aria-label="Menu">
        <Contents {...props} />
        <button type="button" className="plain" onClick={() => drawer.current?.close()}>
          Close menu
        </button>
      </dialog>
    </>
  );
}

const Brand = () => (
  <span className="brand">
    <img src="/clawd.svg" alt="" width="40" height="40" />
    AI factory
  </span>
);

function Contents({ projects, current, inMeeting, inSettings, energy }: Props) {
  return (
    <>
      <Brand />
      <a className="button" href={NEW_PROJECT}>
        New project
      </a>
      <nav aria-label="Projects">
        <ul>
          {projects.map((p) => (
            <li key={p.id} className={p === current ? 'open' : undefined}>
              <a
                href={needsYou(p) ? meetingOf(p.id) : officeOf(p.id)}
                aria-current={p === current || undefined}
              >
                <span>{p.name}</span>
                <small className={needsYou(p) || p.problem ? 'flag' : undefined}>{shortStatus(p)}</small>
              </a>
              {p === current && <Rooms id={p.id} inMeeting={inMeeting} />}
            </li>
          ))}
        </ul>
      </nav>
      <a className="settings-link" href={SETTINGS} aria-current={inSettings ? 'page' : undefined}>
        Settings
      </a>
      {energy && <EnergyBar {...energy} />}
    </>
  );
}

const Rooms = ({ id, inMeeting }: { id: string; inMeeting: boolean }) => (
  <ul className="places">
    <li>
      <a href={officeOf(id)} aria-current={inMeeting ? undefined : 'page'}>
        Office
      </a>
    </li>
    <li>
      <a href={meetingOf(id)} aria-current={inMeeting ? 'page' : undefined}>
        Meeting room
      </a>
    </li>
  </ul>
);

function EnergyBar({ left, resetsAt }: Energy) {
  const percent = Math.round(left * 100);
  return (
    <div className="energy">
      <span>Claude plan: {percent}% left</span>
      <meter aria-label="Claude plan left" value={percent} max={100} />
      {resetsAt && <small>Refills {clock(resetsAt)}</small>}
    </div>
  );
}
