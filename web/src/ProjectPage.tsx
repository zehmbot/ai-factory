import { Building2, RotateCw, Trash2, Users } from 'lucide-react';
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
import { deleteProject, retry } from './api';
import { clock, headline, needsYou, THINGS } from './crew';
import { ErrorText } from './ErrorText';
import { Page } from './Page';
import { meetingOf, NEW_PROJECT, officeOf, useRoute } from './route';
import { useAction } from './useAction';

type Props = { project: Project; action?: ReactNode; className?: string; children: ReactNode };

/** A project's page: what is happening, its two rooms, and what to do next. */
export function ProjectPage({ project, action, className, children }: Props) {
  const { problem } = project;
  const { inMeeting } = useRoute();
  const deciding = inMeeting && needsYou(project);
  const advice =
    stageOf(project) === 'demo'
      ? `Open the ${THINGS[project.kind]}, ask for any changes, then approve it.`
      : 'Read the spec, ask for any changes, then approve it.';
  const status = deciding ? advice : headline(project);
  return (
    <Page
      title={project.name}
      description={problem ? 'Work is paused.' : status}
      className={className}
      notice={problem && <Paused id={project.id} {...problem} />}
      actions={
        <>
          <Rooms project={project} inMeeting={inMeeting} />
          {!problem && action}
          <DeleteProject project={project} />
        </>
      }
    >
      {children}
    </Page>
  );
}

function Rooms({ project, inMeeting }: { project: Project; inMeeting: boolean }) {
  const rooms = [
    { name: 'Office', href: officeOf(project.id), Icon: Building2, isOpen: !inMeeting },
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
          {name === 'Meeting' && needsYou(project) && !isOpen && (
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

function Paused({ id, message, retryAt }: { id: string } & NonNullable<Project['problem']>) {
  const { busy, error, run } = useAction();
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 border-b bg-primary/8 px-4 py-2.5 text-sm">
      <p className="flex-1 basis-64">
        {message} {retryAt && `Work continues by itself ${clock(retryAt)}.`}
      </p>
      <ErrorText>{error}</ErrorText>
      <Button size="sm" disabled={busy} onClick={() => run(() => retry(id))}>
        <RotateCw />
        Try again
      </Button>
    </div>
  );
}
