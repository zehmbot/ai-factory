import { useState } from 'react';
import { hasUnread, stageOf, type Project } from '../../server/project.ts';
import { approve, reopen, sendMessage } from './api';
import { drawMeeting, MEETING_HEIGHT, SEATS } from './art/meeting';
import { PixelCanvas } from './art/PixelCanvas';
import { NAMES } from './crew';
import { PageHeader } from './PageHeader';
import { useAction } from './useAction';

const nameOf = (who: (typeof SEATS)[number]) => (who === 'you' ? 'You' : NAMES[who]);

export function MeetingRoom({ project }: { project: Project }) {
  const teamIsHere = stageOf(project) === 'meeting';
  const speaker = hasUnread(project) ? 'pm' : (project.chat.at(-1)?.who ?? null);
  return (
    <>
      <PageHeader project={project} action={<Decision project={project} />} />
      <div className="frame">
        <PixelCanvas
          scale={(width) => {
            if (width > 900) return 5;
            return width > 560 ? 4 : 3;
          }}
          height={MEETING_HEIGHT}
          label={teamIsHere ? 'The team around the meeting table' : 'The meeting room, with only you in it'}
          draw={(r, w, t) => drawMeeting(r, w, t, { teamIsHere, speaker })}
        />
        <div className="seats">
          {SEATS.map((who) => (
            <span key={who}>{nameOf(who)}</span>
          ))}
        </div>
      </div>
      <div className="table">
        <Spec project={project} />
        <Discussion project={project} />
      </div>
    </>
  );
}

function Decision({ project }: { project: Project }) {
  const { busy, error, run } = useAction();
  const { approved } = project;
  if (!approved && stageOf(project) !== 'meeting') return null;
  return (
    <div>
      {approved ? (
        <button type="button" className="second" disabled={busy} onClick={() => run(() => reopen(project.id))}>
          Change the spec
        </button>
      ) : (
        <button type="button" disabled={busy || hasUnread(project)} onClick={() => run(() => approve(project))}>
          Approve the spec
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function Spec({ project }: { project: Project }) {
  const { proposal, version, findings } = project;
  return (
    <section className="panel">
      <h2>Spec{version > 1 && `, version ${version}`}</h2>
      {proposal ? (
        <>
          <p>{proposal.summary}</p>
          <h3>What it does</h3>
          <Points items={proposal.features} />
          <h3>Not in the first version</h3>
          <Points items={proposal.leftOut} />
          <More title="Screens" items={proposal.screens} />
          <More title="How it gets built" items={proposal.build} />
        </>
      ) : (
        <p>The spec appears here when the Product Manager has written it.</p>
      )}
      <More title="Research" items={findings} />
    </section>
  );
}

const Points = ({ items }: { items: string[] }) => (
  <ul>
    {items.map((item) => (
      <li key={item}>{item}</li>
    ))}
  </ul>
);

const More = ({ title, items }: { title: string; items: string[] }) =>
  items.length > 0 && (
    <details>
      <summary>{title}</summary>
      <Points items={items} />
    </details>
  );

/** Sits after the newest message and is remounted for each one, so the list follows the talk. */
const scrollListToEnd = (marker: HTMLDivElement | null) => {
  const list = marker?.parentElement;
  list?.scrollTo({ top: list.scrollHeight });
};

function Discussion({ project }: { project: Project }) {
  const { chat, approved } = project;
  const unread = hasUnread(project);
  const inMeeting = stageOf(project) === 'meeting';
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
            <b>{nameOf(who)}</b>
            {said}
          </p>
        ))}
        {unread && (
          <p className="hint">
            {inMeeting ? 'The Product Manager is answering…' : 'The team reads this before the meeting.'}
          </p>
        )}
        <div key={`${chat.length}-${unread}`} ref={scrollListToEnd} />
      </div>
      {!approved && (
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <input
            aria-label="Message to the team"
            placeholder={inMeeting ? 'Ask a question or request a change' : 'Leave the team a note'}
            value={text}
            maxLength={5000}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className="second" disabled={busy || !text.trim()}>
            Send
          </button>
        </form>
      )}
      {error && <p className="notice" role="alert">{error}</p>}
    </section>
  );
}
