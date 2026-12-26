import { CREWS, type Kind, type RoleId, type Seat } from '../../server/crews.ts';
import { guestsOf, hasUnread, isMeeting, stageOf, type Pace, type Project } from '../../server/project.ts';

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
  gamedev: 'Game Developer',
  test: 'Test Engineer',
  review: 'Code Reviewer',
};

/** Short enough to fit under a chair. */
export const SEAT_NAMES: Record<Seat, string> = {
  research: 'Research',
  pm: 'Product',
  cto: 'CTO',
  design: 'Design',
  front: 'Frontend',
  back: 'Backend',
  gamedesign: 'Design',
  level: 'Levels',
  art: 'Art',
  gamedev: 'Code',
  test: 'Tester',
  review: 'Reviewer',
  you: 'You',
};

/** What the crew is making, in the words of the interface. */
export const THINGS: Record<Kind, string> = { web: 'app', game: 'game' };

export type Mood = Project['workers'][RoleId]['status'] | 'away';

/** What a worker's office shows right now. */
export function lookAt(p: Project, id: RoleId): { mood: Mood; doing: string; log: string[]; pace?: Pace } {
  const { status, doing, log, pace } = p.workers[id];
  if (isMeeting(p) && guestsOf(p).includes(id)) return { mood: 'away', doing: 'In the meeting room', log };
  return { mood: status, doing: doing || 'Waiting for their turn', log, pace };
}

export const needsYou = (p: Project) => isMeeting(p) && !hasUnread(p) && !p.problem;

export type Status = 'Needs you' | 'Working' | 'Resting' | 'Stuck' | 'Finished';

export function shortStatus(p: Project): Status {
  if (p.problem) return p.problem.retryAt ? 'Resting' : 'Stuck';
  if (needsYou(p)) return 'Needs you';
  return stageOf(p) === 'done' ? 'Finished' : 'Working';
}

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
