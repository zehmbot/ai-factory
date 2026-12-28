import { AudioLines, Palette, Users, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { RoleId } from '../../server/crews.ts';
import type { Project } from '../../server/project.ts';
import { lookAt, NAMES, needsYou, roomsThatNeedYou, WHY_STOPPED } from './crew';
import { OfficeFloor } from './floor/OfficeFloor';
import { ProjectPage } from './ProjectPage';
import { roomThatNeedsYou } from './route';
import { GoesOn } from './Stopped';
import { TimeDetails } from './TimeLeft';

const DOORS = {
  art: { Icon: Palette, label: 'Open the art room' },
  sound: { Icon: AudioLines, label: 'Open the sound room' },
  meeting: { Icon: Users, label: 'Join the meeting' },
};

export function Office({ project }: { project: Project }) {
  const [selected, setSelected] = useState<RoleId | null>(null);
  const { Icon, label } = DOORS[roomsThatNeedYou(project)[0] ?? 'meeting'];
  const join = (
    <Button render={<a href={roomThatNeedsYou(project)} />} nativeButton={false}>
      <Icon />
      {label}
    </Button>
  );
  return (
    <ProjectPage project={project} action={needsYou(project) && join} className="relative overflow-hidden p-0">
      <OfficeFloor
        project={project}
        selected={selected}
        onSelect={(id) => setSelected(id === selected ? null : id)}
      />
      {selected && <WorkerCard project={project} id={selected} onClose={() => setSelected(null)} />}
    </ProjectPage>
  );
}

function WorkerCard({ project, id, onClose }: { project: Project; id: RoleId; onClose: () => void }) {
  const { doing, log, pace, stop } = lookAt(project, id);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    addEventListener('keydown', closeOnEscape);
    return () => removeEventListener('keydown', closeOnEscape);
  }, [onClose]);
  return (
    <aside
      aria-label={NAMES[id]}
      className="absolute top-4 right-4 z-10 flex max-h-[calc(100%-2rem)] w-80 max-w-[calc(100%-2rem)]"
    >
      <Card className="flex-1 shadow-lg">
      <CardHeader>
        <CardTitle>
          <h2>{NAMES[id]}</h2>
        </CardTitle>
        <CardDescription>{doing}</CardDescription>
        <CardAction>
          <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </CardAction>
      </CardHeader>
      {stop && (
        <CardContent className="border-t pt-3">
          <p className="font-semibold text-destructive">Stopped: {WHY_STOPPED[stop.reason].toLowerCase()}</p>
          <p>
            <GoesOn stop={stop} />
          </p>
        </CardContent>
      )}
      {pace && (
        <CardContent className="border-t pt-3">
          <TimeDetails pace={pace} />
        </CardContent>
      )}
      {log.length > 1 && (
        <CardContent className="flex min-h-0 flex-col gap-2 overflow-y-auto border-t pt-3">
          <h3 className="font-medium">What they did</h3>
          <ol className="flex flex-col gap-2 text-muted-foreground">
            {log.map((entry, i) => (
              // oxlint-disable-next-line react/no-array-index-key -- the log only grows at the end
              <li key={i} className="wrap-anywhere">
                {entry}
              </li>
            ))}
          </ol>
        </CardContent>
      )}
      </Card>
    </aside>
  );
}
