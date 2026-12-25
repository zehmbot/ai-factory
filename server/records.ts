/** Creating, upgrading and writing down project records. */

import { randomUUID } from 'node:crypto';
import type { DeveloperId, Project, RoleId, Worker } from './project.ts';

const MAX_LOG = 40;

export const DEVELOPERS: DeveloperId[] = ['front', 'back'];
export const ROLES: RoleId[] = ['research', 'pm', 'cto', 'design', ...DEVELOPERS, 'test', 'review'];

const newWorkers = () =>
  Object.fromEntries(
    ROLES.map((id): [RoleId, Worker] => [id, { status: 'idle', doing: '', log: [] }]),
  ) as Record<RoleId, Worker>;

export const newProject = (idea: string): Project => ({
  id: randomUUID(),
  created: Date.now(),
  name: workingTitle(idea),
  idea,
  findings: [],
  proposal: null,
  opinions: {},
  stackSettled: false,
  version: 0,
  approved: false,
  folder: null,
  build: null,
  shipped: false,
  repo: null,
  chat: [],
  answered: 0,
  workers: newWorkers(),
  problem: null,
});

/** Projects saved before the crew chose stacks go back to the team for one, then to the user. */
export function upgrade(saved: Project): Project {
  const p = { ...newProject(saved.idea), ...saved, workers: { ...newWorkers(), ...saved.workers } };
  if (p.proposal) p.proposal = { ...p.proposal, look: p.proposal.look ?? [] };
  if (p.proposal && !p.proposal.stack) {
    p.proposal.stack = [];
    p.approved = false;
  }
  return p;
}

/** Shown until the Trend Researcher names the project. */
function workingTitle(idea: string) {
  const [sentence = ''] = idea.trim().split(/[.!?\n]/);
  if (sentence.length <= 40) return sentence || 'New project';
  return `${sentence.slice(0, 40).replace(/\s+\S*$/, '')}…`;
}

export function setWorker(p: Project, role: RoleId, status: Worker['status'], text: string) {
  const { log } = p.workers[role];
  const newLog = log.at(-1) === text ? log : [...log, text].slice(-MAX_LOG);
  p.workers[role] = { status, doing: text, log: newLog };
}

export function specFile({ name, idea, proposal, findings }: Project) {
  const { summary, features, leftOut, screens, look, stack, build } = proposal!;
  const sections = Object.entries({
    'What it does': features,
    'Not in the first version': leftOut,
    Screens: screens,
    Look: look,
    Stack: stack.map(({ part, choice, why }) => `${part}: ${choice}. ${why}`),
    'How it gets built': build,
    Research: findings,
  }).map(([title, items]) => `## ${title}\n\n${items.map((item) => `- ${item}`).join('\n')}`);
  return `${[`# ${name}`, summary, ...sections, `## Original idea\n\n${idea}`].join('\n\n')}\n`;
}
