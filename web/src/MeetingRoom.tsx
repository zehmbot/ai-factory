import { ArrowUp, Check } from 'lucide-react';
import { useState } from 'react';
import type { Seat } from '../../server/crews.ts';
import { guestsOf, hasUnread, isMeeting, stageOf, type Project } from '../../server/project.ts';
import { approve, sendMessage } from './api';
import { appTabs, isReady } from './app-tabs';
import { drawMeeting, MEETING_HEIGHT } from './art/meeting';
import { PixelCanvas } from './art/PixelCanvas';
import { NAMES, SEAT_NAMES, THINGS } from './crew';
import { PageHeader } from './PageHeader';
import { specTabs } from './spec-tabs';
import { Tabs } from './Tabs';
import { useAction } from './useAction';

/** Seven chairs have to fit above the discussion, without taking the room it needs. */
const pixelSize = (width: number) => (width > 560 ? 3 : 2);

export function MeetingRoom({ project }: { project: Project }) {
  const { approved, version } = project;
  const title = approved ? `The ${THINGS[project.kind]}` : 'Spec';
  return (
    <>
      <PageHeader project={project} action={isMeeting(project) && <Approve project={project} />} />
      <div className="meeting">
        <section className="panel">
          <h2>
            {title}
            {!approved && version > 1 && `, version ${version}`}
          </h2>
          {/* The key opens the first tab again when there is something new to show. */}
          <Tabs
            key={`${approved} ${isReady(project)}`}
            label={title}
            tabs={approved ? appTabs(project) : specTabs(project)}
          />
        </section>
        <div className="talk">
          <Team project={project} />
          <Discussion project={project} />
        </div>
      </div>
    </>
  );
}

function Team({ project }: { project: Project }) {
  const teamIsHere = isMeeting(project);
  const seats: Seat[] = [...guestsOf(project), 'you'];
  const answering = project.approved ? 'cto' : 'pm';
  const speaker = hasUnread(project) ? answering : (project.chat.at(-1)?.who ?? null);
  return (
    <div className="frame">
      <PixelCanvas
        scale={pixelSize}
        height={MEETING_HEIGHT}
        label={teamIsHere ? 'The team around the meeting table' : 'The meeting room, with only you in it'}
        draw={(r, w, t) => drawMeeting(r, w, t, { seats, teamIsHere, speaker })}
      />
      <div className="seats">
        {seats.map((who) => (
          <span key={who}>{SEAT_NAMES[who]}</span>
        ))}
      </div>
    </div>
  );
}

function Approve({ project }: { project: Project }) {
  const { busy, error, run } = useAction();
  const appLabel = project.repo ? 'Approve and send to GitHub' : `Approve the ${THINGS[project.kind]}`;
  return (
    <div>
      <button type="button" disabled={busy || hasUnread(project)} onClick={() => run(() => approve(project))}>
        <Check />
        {project.approved ? appLabel : 'Approve and start building'}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

/** Keeps the newest message in view, both when one arrives and when the list changes size. */
function followNewest(list: HTMLDivElement) {
  const scrollToEnd = () => list.scrollTo({ top: list.scrollHeight });
  const size = new ResizeObserver(scrollToEnd);
  const messages = new MutationObserver(scrollToEnd);
  size.observe(list);
  messages.observe(list, { childList: true });
  return () => {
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

  const send = () =>
    run(async () => {
      await sendMessage(project.id, text);
      setText('');
    });

  return (
    <section className="panel">
      <h2>Discussion</h2>
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- lets the keyboard scroll it */}
      <div ref={followNewest} className="chat" role="log" aria-label="Discussion" tabIndex={0}>
        {chat.length === 0 && <p className="hint">Nobody has spoken yet.</p>}
        {chat.map(({ who, text: said }, i) => (
          // oxlint-disable-next-line react/no-array-index-key -- the chat only grows at the end
          <p key={i} className={who === 'you' ? 'you' : undefined}>
            <b>{who === 'you' ? 'You' : NAMES[who]}</b>
            {said}
          </p>
        ))}
        {unread && (
          <p className="hint">
            {canAnswer ? 'The team is answering…' : 'The team reads this before the next meeting.'}
          </p>
        )}
      </div>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          aria-label="Message to the team"
          placeholder={canAnswer ? 'Ask a question or request a change' : 'Leave the team a note'}
          value={text}
          maxLength={5000}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="send" aria-label="Send" title="Send" disabled={busy || !text.trim()}>
          <ArrowUp />
        </button>
      </form>
      {error && <p className="notice" role="alert">{error}</p>}
    </section>
  );
}
