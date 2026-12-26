import { ArrowUp, Check, Paperclip } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { hasUnread, isMeeting, stageOf, type Project } from '../../server/project.ts';
import { approve, sendMessage } from './api';
import { appParts, isReady } from './app-parts';
import { NAMES, THINGS } from './crew';
import { ErrorText } from './ErrorText';
import { SentFiles, WaitingFiles } from './FileChips';
import { FILE_INPUT, FILE_TYPES, chooseFiles, useAttachments, useFileDrop } from './files';
import { MeetingTable } from './floor/MeetingTable';
import { Parts } from './Parts';
import { ProjectPage } from './ProjectPage';
import { specParts } from './spec-parts';
import { useAction } from './useAction';

/** On a wide screen the whole meeting fits without scrolling, like a video call. */
export function MeetingRoom({ project }: { project: Project }) {
  const { approved, version } = project;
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
        <Discussion project={project} />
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

/** Keeps the newest message in view, both when one arrives and when the list changes size. */
function followNewest(list: HTMLDivElement) {
  const scrollToEnd = () => list.scrollTo({ top: list.scrollHeight });
  const size = new ResizeObserver(scrollToEnd);
  const messages = new MutationObserver(scrollToEnd);
  size.observe(list);
  messages.observe(list, { childList: true });
  // Pictures in messages take up room only once they have loaded.
  list.addEventListener('load', scrollToEnd, { capture: true });
  return () => {
    list.removeEventListener('load', scrollToEnd, { capture: true });
    size.disconnect();
    messages.disconnect();
  };
}

function Discussion({ project }: { project: Project }) {
  const { chat } = project;
  const unread = hasUnread(project);
  const canAnswer = isMeeting(project) || stageOf(project) === 'done';
  const [text, setText] = useState('');
  const { busy, error, run } = useAction();
  const { attachments, add, remove, clear, upload } = useAttachments();
  const dragging = useFileDrop(add);
  const isEmpty = !text.trim() && attachments.length === 0;

  const send = () =>
    run(async () => {
      await sendMessage(project.id, text, await upload(project.id));
      setText('');
      clear();
    });

  return (
    <>
      <CardContent className="flex min-h-0 flex-1 flex-col border-t px-0">
        {/* oxlint-disable jsx-a11y/no-noninteractive-tabindex -- lets the keyboard scroll it */}
        <div
          ref={followNewest}
          role="log"
          aria-label="Discussion"
          tabIndex={0}
          className="flex max-h-96 min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset lg:max-h-none"
        >
          {/* oxlint-enable jsx-a11y/no-noninteractive-tabindex */}
          {chat.length === 0 && <p className="text-muted-foreground">Nobody has spoken yet.</p>}
          {chat.map(({ who, text: said, files }, i) => (
            // oxlint-disable-next-line react/no-array-index-key -- the chat only grows at the end
            <div key={i} className={cn('flex max-w-[90%] flex-col gap-1', who === 'you' && 'items-end self-end')}>
              <span className="text-xs text-muted-foreground">{who === 'you' ? 'You' : NAMES[who]}</span>
              {files && <SentFiles projectId={project.id} names={files} />}
              {said && (
                <p
                  className={cn(
                    'bg-muted px-3 py-2 leading-relaxed wrap-anywhere whitespace-pre-line',
                    who === 'you' && 'bg-primary text-primary-foreground',
                  )}
                >
                  {said}
                </p>
              )}
            </div>
          ))}
          {unread && (
            <p className="text-muted-foreground">
              {canAnswer ? 'The team is answering…' : 'The team reads this before the next meeting.'}
            </p>
          )}
        </div>
      </CardContent>
      <CardFooter className={cn('flex-col items-stretch gap-2 p-3', dragging && 'bg-primary/10 ring-2 ring-primary ring-inset')}>
        {dragging && <p className="text-sm font-medium">Drop your files to give them to the team.</p>}
        {attachments.length > 0 && (
          <>
            <WaitingFiles files={attachments} onRemove={remove} />
            <p className="text-xs text-muted-foreground">
              By sending files, you confirm that you’re allowed to use them. Tell the team what they’re for.
            </p>
          </>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <input
            id={FILE_INPUT}
            type="file"
            multiple
            hidden
            accept={FILE_TYPES}
            onChange={(e) => {
              add(e.target.files!);
              // Lets the user choose the same file again.
              e.target.value = '';
            }}
          />
          <Button variant="outline" size="icon" aria-label="Add files" title="Add files" onClick={chooseFiles}>
            <Paperclip />
          </Button>
          <Input
            aria-label="Message to the team"
            placeholder={canAnswer ? 'Ask a question or request a change' : 'Leave the team a note'}
            className="bg-background"
            value={text}
            maxLength={5000}
            onChange={(e) => setText(e.target.value)}
            onPaste={(e) => add(e.clipboardData.files)}
          />
          <Button type="submit" size="icon" aria-label="Send" title="Send" disabled={busy || isEmpty}>
            <ArrowUp />
          </Button>
        </form>
        <ErrorText>{error}</ErrorText>
      </CardFooter>
    </>
  );
}
