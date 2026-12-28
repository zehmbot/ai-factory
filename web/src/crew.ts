import { CREWS, type Kind, type RoleId, type Seat } from '../../server/crews.ts';
import { guestsOf, hasUnread, isMeeting, isReadyForYou, stageOf, type Pace, type Project, type Stop, type StopReason } from '../../server/project.ts';

export const NAMES: Record<RoleId, string> = {
  research: 'Trend Researcher',
  pm: 'Product Manager',
  cto: 'CTO',
  design: 'UI Designer',
  front: 'Frontend Developer',
  back: 'Backend Developer',
  gamedesign: 'Game Designer',
  level: 'Level Designer',
  art: 'Technical Artist',
  sound: 'Sound Designer',
  gamedev: 'Game Developer',
  test: 'Test Engineer',
  review: 'Code Reviewer',
};

/** Short enough to fit under a chair. */
export const SEAT_NAMES: Record<Seat, string> = {
  research: 'Research',
  pm: 'Product',
  cto: 'CTO',
  design: 'UI',
  front: 'Frontend',
  back: 'Backend',
  gamedesign: 'Design',
  level: 'Levels',
  art: 'Art',
  sound: 'Sound',
  gamedev: 'Code',
  test: 'Tester',
  review: 'Reviewer',
  you: 'You',
};

/** What the crew is making, in the words of the interface. */
export const THINGS: Record<Kind, string> = { web: 'app', game: 'game' };

export const WHY_STOPPED: Record<StopReason, string> = {
  session: 'Session limit reached',
  week: 'Weekly limit reached',
  plan: 'Plan limit reached',
  memory: 'Memory full',
  time: 'Took too long',
  account: 'Claude account problem',
  service: 'Claude isn’t answering',
  other: 'Something went wrong',
};

/** Why work stopped. One worker can be stopped while their colleagues still finish. */
export const stopOf = (p: Project): Stop | null =>
  p.problem ?? CREWS[p.kind].roles.map((id) => p.workers[id].stop).find(Boolean) ?? null;

export function whoStopped(p: Project) {
  const stopped = CREWS[p.kind].roles.filter((id) => p.workers[id].stop);
  if (stopped.length > 1) return `${stopped.length} workers`;
  return stopped[0] ? `The ${NAMES[stopped[0]]}` : 'Work';
}

export type Mood = Project['workers'][RoleId]['status'] | 'away';

/** What a worker's office shows right now. */
type Look = { mood: Mood; doing: string; log: string[]; pace?: Pace; stop?: Stop };

export function lookAt(p: Project, id: RoleId): Look {
  const { status, doing, log, pace, stop } = p.workers[id];
  if (isMeeting(p) && guestsOf(p).includes(id)) return { mood: 'away', doing: 'In the meeting room', log };
  return { mood: status, doing: doing || 'Waiting for their turn', log, pace, stop };
}

export type Room = 'art' | 'sound' | 'meeting';

/** The rooms where something waits for the user. The others may still be working. */
export function roomsThatNeedYou(p: Project): Room[] {
  if (p.problem) return [];
  if (stageOf(p) !== 'art') return isMeeting(p) && !hasUnread(p) ? ['meeting'] : [];
  const { art = [], screens = [], sounds = [] } = p.build!;
  return [...([...art, ...screens].some(isReadyForYou) ? ['art' as const] : []), ...(sounds.some(isReadyForYou) ? ['sound' as const] : [])];
}

export const needsYou = (p: Project) => roomsThatNeedYou(p).length > 0;

export type Status = 'Needs you' | 'Working' | 'Stopped' | 'Finished';

/** Nothing goes on until the user does something. */
export const waitsForYou = (p: Project) => needsYou(p) || (p.problem !== null && !p.problem.retryAt);

export function shortStatus(p: Project): Status {
  if (stopOf(p)) return 'Stopped';
  if (needsYou(p)) return 'Needs you';
  return stageOf(p) === 'done' ? 'Finished' : 'Working';
}

const allApproved = (pieces: { status: string }[]) => pieces.every(({ status }) => status === 'approved');

export function headline(p: Project) {
  const thing = THINGS[p.kind];
  switch (stageOf(p)) {
    case 'research':
      return 'The Trend Researcher is looking into your idea.';
    case 'spec':
      return 'The Product Manager is writing the spec.';
    case 'plan':
      return `The CTO is choosing a stack while the ${NAMES[CREWS[p.kind].designer]} plans the design.`;
    case 'stack':
      return 'The team is discussing the stack.';
    case 'meeting':
      return hasUnread(p) ? 'The team is answering you.' : 'The spec is ready, and the team wants to show you.';
    case 'split':
      return 'The CTO is splitting up the work.';
    case 'art': {
      const [first] = roomsThatNeedYou(p);
      if (first === 'art') {
        return p.build!.art?.some(isReadyForYou)
          ? 'The Technical Artist wants to show you the models.'
          : 'The UI Designer wants to show you the screens.';
      }
      if (first === 'sound') return 'The Sound Designer wants you to listen to the sounds.';
      const { art = [], screens = [], sounds = [] } = p.build!;
      const left = [
        ...(allApproved(art) ? [] : ['models']),
        ...(allApproved(screens) ? [] : ['screens']),
        ...(allApproved(sounds) ? [] : ['sounds']),
      ];
      return `The team is making the ${new Intl.ListFormat('en', { type: 'conjunction' }).format(left)}.`;
    }
    case 'build': {
      const { tasks } = p.build!;
      const next = tasks.findIndex((task) => !task.done);
      return `Building, task ${next + 1} of ${tasks.length}: ${tasks[next]!.title}.`;
    }
    case 'check':
      return `The team is testing the ${thing} and reading the code.`;
    case 'demo':
      return hasUnread(p) ? 'The team is answering you.' : `The ${thing} is ready, and the team wants to show you.`;
    case 'done':
      if (hasUnread(p)) return 'The team is answering you.';
      if (p.repo?.pushed) return 'Finished, and saved on GitHub.';
      return p.repo ? 'Finished. Sending it to GitHub.' : 'Finished.';
  }
}

export function clock(seconds: number) {
  const date = new Date(seconds * 1000);
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${date.toLocaleDateString([], { weekday: 'long' })}, ${time}`;
}
