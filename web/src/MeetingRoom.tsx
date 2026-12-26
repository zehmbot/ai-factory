import { useState } from 'react';
import type { Seat } from '../../server/crews.ts';
import { guestsOf, hasUnread, isMeeting, stageOf, type Project } from '../../server/project.ts';
import { approve, sendMessage } from './api';
import { drawMeeting, MEETING_HEIGHT } from './art/meeting';
import { PixelCanvas } from './art/PixelCanvas';
import { BuiltApp } from './BuiltApp';
import { NAMES, SEAT_NAMES, THINGS } from './crew';
import { PageHeader } from './PageHeader';
import { Spec } from './Spec';
import { useAction } from './useAction';

/** Seven chairs have to fit, so narrow screens get smaller pixels. */
function pixelSize(width: number) {
  if (width > 900) return 5;
  return width > 560 ? 4 : 2;
}

export function MeetingRoom({ project }: { project: Project }) {
  const { approved, version, chat } = project;
  const teamIsHere = isMeeting(project);
  const seats: Seat[] = [...guestsOf(project), 'you'];
  const answering = approved ? 'cto' : 'pm';
  const speaker = hasUnread(project) ? answering : (chat.at(-1)?.who ?? null);
  return (
    <>
      <PageHeader project={project} action={teamIsHere && <Approve project={project} />} />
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
      <div className="table">
        <section className="panel">
          <h2>
            {approved ? `The ${THINGS[project.kind]}` : 'Spec'}
            {!approved && version > 1 && `, version ${version}`}
          </h2>
          {approved ? <BuiltApp project={project} /> : <Spec project={project} />}
        </section>
        <Discussion project={project} />
      </div>
    </>
  );
}

function Approve({ project }: { project: Project }) {
  const { busy, error, run } = useAction();
  const appLabel = project.repo ? 'Approve and send to GitHub' : `Approve the ${THINGS[project.kind]}`;
  return (
    <div>
      <button type="button" disabled={busy || hasUnread(project)} onClick={() => run(() => approve(project))}>
        {project.approved ? appLabel : 'Approve and start building'}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

/** Sits after the newest message and is remounted for each one, so the list follows the talk. */
const scrollListToEnd = (marker: HTMLDivElement | null) => {
  const list = marker?.parentElement;
  list?.scrollTo({ top: list.scrollHeight });
};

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
      <div className="chat" role="log" aria-label="Discussion" tabIndex={0}>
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
        <div key={`${chat.length}-${unread}`} ref={scrollListToEnd} />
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
        <button type="submit" className="second" disabled={busy || !text.trim()}>
          Send
        </button>
      </form>
      {error && <p className="notice" role="alert">{error}</p>}
    </section>
  );
}
