/** Creating, upgrading and writing down project records. */

import { randomUUID } from 'node:crypto';
import { CREWS, type Kind, type RoleId } from './crews.ts';
import { GODOT_IMAGE } from './godot.ts';
import type { Project, Stop, Worker } from './project.ts';

const MAX_LOG = 40;

/** Everyone gets a record, so nothing has to ask whether a worker belongs to this crew. */
const newWorkers = () =>
  Object.fromEntries(
    Object.values(CREWS)
      .flatMap((crew) => crew.roles)
      .map((id): [RoleId, Worker] => [id, { status: 'idle', doing: '', log: [] }]),
  ) as Record<RoleId, Worker>;

export const newProject = (kind: Kind, idea: string, style: string | null = null): Project => ({
  id: randomUUID(),
  kind,
  created: Date.now(),
  name: workingTitle(idea),
  idea,
  style,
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
  files: [],
  sample: null,
  chat: [],
  answered: 0,
  workers: newWorkers(),
  problem: null,
});

/**
 * Fills in what older versions didn't save. Projects from before the crew chose stacks go back to
 * the team for one, then to the user.
 */
export function upgrade(saved: Project): Project {
  const blank = newProject('web', saved.idea);
  const p = { ...blank, ...saved, workers: { ...blank.workers, ...saved.workers } };
  // Whoever was working when the factory closed starts that job again.
  for (const worker of Object.values(p.workers)) delete worker.pace;
  // A sample that was being made is made again, unless there is an older one to show.
  if (p.sample?.status === 'working') p.sample = p.sample.pictureAt ? { ...p.sample, status: 'ready' } : null;
  if (p.build?.art) p.build = { ...p.build, art: p.build.art.map((piece) => ({ ...piece, making: false })) };
  if (p.build?.screens) p.build = { ...p.build, screens: p.build.screens.map((piece) => ({ ...piece, making: false })) };
  if (p.build?.sounds) p.build = { ...p.build, sounds: p.build.sounds.map((piece) => ({ ...piece, making: false })) };
  // Godot games from before the crew had Blender.
  if (p.build?.image.startsWith('ai-factory-godot:')) p.build = { ...p.build, image: GODOT_IMAGE };
  if (p.problem && !p.problem.reason) {
    p.problem = { ...p.problem, reason: p.problem.retryAt ? 'plan' : 'other', who: null };
  }
  if (p.proposal) {
    p.proposal = { ...p.proposal, look: p.proposal.look ?? [], play: p.proposal.play ?? [], style: p.proposal.style ?? null };
  }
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
  const { log, pace } = p.workers[role];
  const newLog = log.at(-1) === text ? log : [...log, text].slice(-MAX_LOG);
  p.workers[role] = { status, doing: text, log: newLog, pace: status === 'working' ? pace : undefined };
}

export function stopWorker(p: Project, role: RoleId, stop: Stop) {
  setWorker(p, role, 'stuck', stop.message);
  p.workers[role].stop = stop;
}

export function specFile({ name, idea, proposal, findings }: Project) {
  const { summary, features, leftOut, play, screens, look, style, stack, build } = proposal!;
  const sections = Object.entries({
    'What it does': features,
    'Not in the first version': leftOut,
    'How it plays': play,
    Screens: screens,
    Look: [...(style ? [`Art style: ${style.wanted}`] : []), ...look],
    Stack: stack.map(({ part, choice, why }) => `${part}: ${choice}. ${why}`),
    'How it gets built': build,
    Research: findings,
  })
    .filter(([, items]) => items.length > 0)
    .map(([title, items]) => `## ${title}\n\n${items.map((item) => `- ${item}`).join('\n')}`);
  return `${[`# ${name}`, summary, ...sections, `## Original idea\n\n${idea}`].join('\n\n')}\n`;
}
