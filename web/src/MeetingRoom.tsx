import { Check } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardHeader, CardTitle } from '@/components/ui/card';
import { hasUnread, isMeeting, stageOf, type Project } from '../../server/project.ts';
import { approve, sendMessage } from './api';
import { appParts, isReady } from './app-parts';
import { Chat } from './Chat';
import { THINGS } from './crew';
import { ErrorText } from './ErrorText';
import { MeetingTable } from './floor/MeetingTable';
import { Parts } from './Parts';
import { ProjectPage } from './ProjectPage';
import { specParts } from './spec-parts';
import { useAction } from './useAction';

/** On a wide screen the whole meeting fits without scrolling, like a video call. */
export function MeetingRoom({ project }: { project: Project }) {
  const { approved, version } = project;
  const canAnswer = isMeeting(project) || stageOf(project) === 'done';
  const title = approved ? `The ${THINGS[project.kind]}` : 'Spec';
  return (
    <ProjectPage
      project={project}
      action={isMeeting(project) && <Approve project={project} />}
      className="grid auto-rows-max gap-4 bg-muted/50 lg:grid-cols-[1.25fr_1fr] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden"
    >
      <Card className="min-h-0 pb-3">
        <CardHeader>
          <CardTitle>
            <h2>{title}</h2>
          </CardTitle>
          {!approved && version > 1 && (
            <CardAction>
              <Badge variant="outline">Version {version}</Badge>
            </CardAction>
          )}
        </CardHeader>
        {/* The key opens the first part again when there is something new to show. */}
        <Parts
          key={`${approved} ${isReady(project)}`}
          parts={approved ? appParts(project) : specParts(project)}
        />
      </Card>
      <Card className="min-h-0 gap-0 pt-0">
        <MeetingTable project={project} />
        <Chat
          projectId={project.id}
          label="Discussion"
          chat={project.chat}
          waiting={hasUnread(project) && (canAnswer ? 'The team is answering…' : 'The team reads this before the next meeting.')}
          empty="Nobody has spoken yet."
          to="the team"
          placeholder={canAnswer ? 'Ask a question or request a change' : 'Leave the team a note'}
          onSend={(text, files) => sendMessage(project.id, text, files)}
        />
      </Card>
    </ProjectPage>
  );
}

function Approve({ project }: { project: Project }) {
  const { busy, error, run } = useAction();
  const appLabel = project.repo ? 'Approve and send to GitHub' : `Approve the ${THINGS[project.kind]}`;
  return (
    <>
      <ErrorText>{error}</ErrorText>
      <Button disabled={busy || hasUnread(project)} onClick={() => run(() => approve(project))}>
        <Check />
        {project.approved ? appLabel : 'Approve and start building'}
      </Button>
    </>
  );
}
