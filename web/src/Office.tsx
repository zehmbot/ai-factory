import { Users, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { RoleId } from '../../server/crews.ts';
import type { Project } from '../../server/project.ts';
import { lookAt, NAMES, needsYou } from './crew';
import { OfficeFloor } from './floor/OfficeFloor';
import { PageHeader } from './PageHeader';
import { meetingOf } from './route';

export function Office({ project }: { project: Project }) {
  const [selected, setSelected] = useState<RoleId | null>(null);
  const join = (
    <a className="button" href={meetingOf(project.id)}>
      <Users />
      Join the meeting
    </a>
  );
  return (
    <>
      <PageHeader project={project} action={needsYou(project) && join} />
      <div className="office">
        <OfficeFloor
          project={project}
          selected={selected}
          onSelect={(id) => setSelected(id === selected ? null : id)}
        />
        {selected && <WorkerCard project={project} id={selected} onClose={() => setSelected(null)} />}
      </div>
    </>
  );
}

function WorkerCard({ project, id, onClose }: { project: Project; id: RoleId; onClose: () => void }) {
  const { doing, log } = lookAt(project, id);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    addEventListener('keydown', closeOnEscape);
    return () => removeEventListener('keydown', closeOnEscape);
  }, [onClose]);
  return (
    <aside className="worker-card" aria-label={NAMES[id]}>
      <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
        <X />
      </button>
      <h2>{NAMES[id]}</h2>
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
    </aside>
  );
}
