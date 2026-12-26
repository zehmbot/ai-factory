import {
  BellRing,
  Check,
  Gamepad2,
  Globe,
  LoaderCircle,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  TriangleAlert,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Kind } from '../../server/crews.ts';
import type { Energy, Project } from '../../server/project.ts';
import { clock, needsYou, shortStatus, type Status } from './crew';
import { meetingOf, NEW_PROJECT, officeOf, SETTINGS } from './route';

type Props = {
  projects: Project[];
  current: Project | undefined;
  inSettings: boolean;
  energy: Energy | null;
};

export const KIND_ICONS: Record<Kind, LucideIcon> = { web: Globe, game: Gamepad2 };

const STATUS_ICONS: Record<Status, LucideIcon> = {
  'Needs you': BellRing,
  Working: LoaderCircle,
  Resting: Moon,
  Stuck: TriangleAlert,
  Finished: Check,
};

const LOW_ENERGY = 0.25;
const FOLDED = 'sidebar-folded';

/** Folds to a strip of icons on wide screens, and hides behind a menu button on narrow ones. */
export function Sidebar(props: Props) {
  const drawer = useRef<HTMLDialogElement>(null);
  const [folded, setFolded] = useState(() => localStorage.getItem(FOLDED) === 'yes');
  useEffect(() => {
    const close = () => drawer.current?.close();
    addEventListener('hashchange', close);
    return () => removeEventListener('hashchange', close);
  }, []);

  function fold() {
    localStorage.setItem(FOLDED, folded ? 'no' : 'yes');
    setFolded(!folded);
  }

  const FoldIcon = folded ? PanelLeftOpen : PanelLeftClose;
  const foldLabel = folded ? 'Show the sidebar' : 'Fold the sidebar';
  return (
    <>
      <aside className={folded ? 'sidebar folded' : 'sidebar'}>
        <div className="sidebar-top">
          <Brand />
          <button type="button" className="icon-button" aria-label={foldLabel} title={foldLabel} onClick={fold}>
            <FoldIcon />
          </button>
        </div>
        <Contents {...props} />
      </aside>
      <header className="topbar">
        <Brand />
        <button
          type="button"
          className="icon-button"
          aria-label="Open the menu"
          onClick={() => drawer.current?.showModal()}
        >
          <Menu />
        </button>
      </header>
      <dialog ref={drawer} className="sidebar drawer" aria-label="Menu">
        <div className="sidebar-top">
          <Brand />
          <button
            type="button"
            className="icon-button"
            aria-label="Close the menu"
            onClick={() => drawer.current?.close()}
          >
            <X />
          </button>
        </div>
        <Contents {...props} />
      </dialog>
    </>
  );
}

const Brand = () => (
  <span className="brand">
    <img src="/clawd.svg" alt="" width="32" height="32" />
    <span className="label">AI factory</span>
  </span>
);

function Contents({ projects, current, inSettings, energy }: Props) {
  return (
    <>
      <a className="button new" href={NEW_PROJECT} title="New project">
        <Plus />
        <span className="label">New project</span>
      </a>
      <nav aria-label="Projects">
        <ul>
          {projects.map((p) => (
            <li key={p.id}>
              <ProjectLink project={p} isCurrent={p === current && !inSettings} />
            </li>
          ))}
        </ul>
      </nav>
      <a className="row" href={SETTINGS} title="Settings" aria-current={inSettings ? 'page' : undefined}>
        <Settings />
        <span className="label">Settings</span>
      </a>
      {energy && <EnergyBar {...energy} />}
    </>
  );
}

function ProjectLink({ project, isCurrent }: { project: Project; isCurrent: boolean }) {
  const status = shortStatus(project);
  const KindIcon = KIND_ICONS[project.kind];
  const StatusIcon = STATUS_ICONS[status];
  return (
    <a
      className="row"
      href={needsYou(project) ? meetingOf(project.id) : officeOf(project.id)}
      title={`${project.name}: ${status.toLowerCase()}`}
      aria-current={isCurrent ? 'page' : undefined}
    >
      <KindIcon />
      <span className="initials" aria-hidden="true">
        {initials(project.name)}
      </span>
      <span className="label">{project.name}</span>
      <span className={`status ${status.toLowerCase().replace(' ', '-')}`}>
        <StatusIcon />
        <span className="unseen">{status}</span>
      </span>
    </a>
  );
}

/** Tells projects apart when the sidebar is folded. */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();

function EnergyBar({ left, resetsAt }: Energy) {
  const percent = Math.round(left * 100);
  const refill = resetsAt ? `Refills ${clock(resetsAt)}` : '';
  return (
    <div className="energy" title={`Claude plan: ${percent}% left. ${refill}`}>
      <Zap />
      <meter aria-label={`Claude plan left. ${refill}`} value={percent} max={100} />
      <span>{percent}%</span>
      {left < LOW_ENERGY && refill && <small>{refill}</small>}
    </div>
  );
}
