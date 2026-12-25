import { hasUnread, stageOf, type Project, type RoleId } from '../../server/project.ts';

export type WorkerId = RoleId | 'front' | 'back' | 'test' | 'review';

export const NAMES: Record<WorkerId, string> = {
  research: 'Trend Researcher',
  pm: 'Product Manager',
  cto: 'CTO',
  design: 'UI Designer',
  front: 'Frontend Developer',
  back: 'Backend Developer',
  test: 'Test Engineer',
  review: 'Code Reviewer',
};

export const WORKERS = Object.keys(NAMES) as WorkerId[];
/** The workers who shape the spec and sit in the meeting. */
export const PLANNERS: RoleId[] = ['research', 'pm', 'cto', 'design'];

export const isPlanner = (id: WorkerId): id is RoleId => (PLANNERS as WorkerId[]).includes(id);

export function workerState(project: Project, id: WorkerId) {
  if (!isPlanner(id)) return { status: 'idle' as const, doing: 'Starts once coding begins', log: [] };
  const worker = project.workers[id];
  return { ...worker, doing: worker.doing || 'Waiting for their turn' };
}

export const needsYou = (p: Project) => stageOf(p) === 'meeting' && !hasUnread(p) && !p.problem;

export function shortStatus(p: Project) {
  if (p.problem) return p.problem.retryAt ? 'Resting' : 'Stuck';
  if (needsYou(p)) return 'Needs you';
  return p.approved ? 'Approved' : 'Working';
}

export function headline(p: Project) {
  switch (stageOf(p)) {
    case 'research':
      return 'Step 1 of 3: the Trend Researcher is looking into your idea.';
    case 'spec':
      return 'Step 2 of 3: the Product Manager is writing the spec.';
    case 'plan':
      return 'Step 3 of 3: the CTO and UI Designer are planning the details.';
    case 'meeting':
      return hasUnread(p) ? 'The team is answering you.' : 'The spec is ready, and the team wants to show you.';
    case 'approved':
      return `Approved and saved in ${p.folder}. The factory can’t write code yet.`;
  }
}

export function clock(seconds: number) {
  const date = new Date(seconds * 1000);
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${date.toLocaleDateString([], { weekday: 'long' })}, ${time}`;
}
