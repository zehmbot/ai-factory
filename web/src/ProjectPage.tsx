import { AudioLines, Building2, Palette, Trash2, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { stageOf, type Project } from '../../server/project.ts';
import { deleteProject } from './api';
import { headline, roomsThatNeedYou, THINGS, type Room } from './crew';
import { ErrorText } from './ErrorText';
import { Page } from './Page';
import { NEW_PROJECT, officeOf, roomOf, useRoute } from './route';
import { StoppedNotice } from './Stopped';
import { useAction } from './useAction';

type Props = { project: Project; action?: ReactNode; className?: string; children: ReactNode };

/** A project's page: what is happening, its two rooms, and what to do next. */
export function ProjectPage({ project, action, className, children }: Props) {
  const { problem } = project;
  const { room } = useRoute();
  const deciding = room !== null && roomsThatNeedYou(project).includes(room);
  const status = deciding ? adviceFor(project, room) : headline(project);
  return (
    <Page
      title={project.name}
      description={problem ? 'Work is paused.' : status}
      className={className}
      notice={<StoppedNotice project={project} />}
      actions={
        <>
          <Rooms project={project} />
          {!problem && action}
          <DeleteProject project={project} />
        </>
      }
    >
      {children}
    </Page>
  );
}

function adviceFor(project: Project, room: Room) {
  if (room === 'art') return 'Look at the models and screens, ask for any changes, then approve them.';
  if (room === 'sound') return 'Listen to the sounds, ask for any changes, then approve them.';
  if (stageOf(project) === 'demo') return `Open the ${THINGS[project.kind]}, ask for any changes, then approve it.`;
  return 'Read the spec, ask for any changes, then approve it.';
}

function Rooms({ project }: { project: Project }) {
  const { room: current } = useRoute();
  const { art = [], screens = [], sounds } = project.build ?? {};
  const waiting = roomsThatNeedYou(project);
  const doors = [
    ...(art.length + screens.length > 0 ? [{ name: 'Art', room: 'art' as const, Icon: Palette }] : []),
    ...(sounds?.length ? [{ name: 'Sound', room: 'sound' as const, Icon: AudioLines }] : []),
    { name: 'Meeting', room: 'meeting' as const, Icon: Users },
  ].map((door) => ({ ...door, href: roomOf(project.id, door.room), isOpen: door.room === current, needsYou: waiting.includes(door.room) }));
  const inOffice = !doors.some(({ isOpen }) => isOpen);
  const rooms = [{ name: 'Office', href: officeOf(project.id), Icon: Building2, isOpen: inOffice, needsYou: false }, ...doors];
  return (
    <nav aria-label="Rooms" className="flex h-8 bg-muted p-[3px]">
      {rooms.map(({ name, href, Icon, isOpen, needsYou }) => (
        <a
          key={name}
          href={href}
          aria-current={isOpen ? 'page' : undefined}
          className={cn(
            'relative flex items-center gap-1.5 px-2.5 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 [&>svg]:size-4',
            isOpen && 'bg-background text-foreground shadow-sm [&>svg]:text-clawd',
          )}
        >
          <Icon />
          {name}
          {needsYou && !isOpen && (
            <span className="absolute -top-1 -right-1 z-10 size-2.5 bg-primary">
              <span className="sr-only">The team is waiting for you</span>
            </span>
          )}
        </a>
      ))}
    </nav>
  );
}

function DeleteProject({ project }: { project: Project }) {
  const { busy, error, run } = useAction();
  const remove = () =>
    run(async () => {
      await deleteProject(project.id);
      location.hash = NEW_PROJECT;
    });
  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={<Button variant="ghost" size="icon" aria-label="Delete project" title="Delete project" />}
      >
        <Trash2 />
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {project.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            The project disappears from the factory.
            {project.folder && ' Files already saved on your PC stay there.'}
          </AlertDialogDescription>
          <ErrorText>{error}</ErrorText>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <Button variant="destructive" disabled={busy} onClick={remove}>
            <Trash2 />
            Delete
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
