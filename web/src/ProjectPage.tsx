import { Building2, Palette, Trash2, Users } from 'lucide-react';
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
import { headline, needsYou, THINGS } from './crew';
import { ErrorText } from './ErrorText';
import { Page } from './Page';
import { artRoomOf, meetingOf, NEW_PROJECT, officeOf, roomThatNeedsYou, useRoute } from './route';
import { StoppedNotice } from './Stopped';
import { useAction } from './useAction';

type Props = { project: Project; action?: ReactNode; className?: string; children: ReactNode };

/** A project's page: what is happening, its two rooms, and what to do next. */
export function ProjectPage({ project, action, className, children }: Props) {
  const { problem } = project;
  const { inMeeting, inArtRoom } = useRoute();
  const stage = stageOf(project);
  const deciding = needsYou(project) && (stage === 'art' ? inArtRoom : inMeeting);
  const status = deciding ? adviceFor(project) : headline(project);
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

function adviceFor(project: Project) {
  switch (stageOf(project)) {
    case 'art':
      return 'Look at the models, ask for any changes, then approve them.';
    case 'demo':
      return `Open the ${THINGS[project.kind]}, ask for any changes, then approve it.`;
    default:
      return 'Read the spec, ask for any changes, then approve it.';
  }
}

function Rooms({ project }: { project: Project }) {
  const { inMeeting, inArtRoom } = useRoute();
  const hasArt = Boolean(project.build?.art?.length);
  const inOffice = !inMeeting && !(inArtRoom && hasArt);
  const rooms = [
    { name: 'Office', href: officeOf(project.id), Icon: Building2, isOpen: inOffice },
    ...(hasArt ? [{ name: 'Art', href: artRoomOf(project.id), Icon: Palette, isOpen: inArtRoom }] : []),
    { name: 'Meeting', href: meetingOf(project.id), Icon: Users, isOpen: inMeeting },
  ];
  return (
    <nav aria-label="Rooms" className="flex h-8 bg-muted p-[3px]">
      {rooms.map(({ name, href, Icon, isOpen }) => (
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
          {href === roomThatNeedsYou(project) && needsYou(project) && !isOpen && (
            <span className="absolute -top-1 -right-1 size-2.5 bg-primary">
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
