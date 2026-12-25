/** What the factory knows about one project. Shared by the server and the interface. */

export type RoleId = 'research' | 'pm' | 'cto' | 'design';
export type Stage = 'research' | 'spec' | 'plan' | 'meeting' | 'approved';

export type Proposal = {
  summary: string;
  features: string[];
  leftOut: string[];
  screens: string[];
  build: string[];
};

export type Worker = {
  status: 'idle' | 'working' | 'done' | 'stuck';
  doing: string;
  log: string[];
};

export type Project = {
  id: string;
  created: number;
  name: string;
  idea: string;
  findings: string[];
  proposal: Proposal | null;
  version: number;
  approved: boolean;
  folder: string | null;
  chat: { who: RoleId | 'you'; text: string }[];
  /** How many chat messages the team has already read. */
  answered: number;
  workers: Record<RoleId, Worker>;
  problem: { message: string; retryAt: number | null } | null;
};

/** How much of the Claude plan is left, from 0 to 1, in its fullest limit window. */
export type Energy = { left: number; resetsAt: number | null };

export type Snapshot = { projects: Project[]; energy: Energy | null };

export function stageOf({ approved, findings, proposal }: Project): Stage {
  if (approved) return 'approved';
  if (findings.length === 0) return 'research';
  if (!proposal) return 'spec';
  return proposal.build.length > 0 && proposal.screens.length > 0 ? 'meeting' : 'plan';
}

export const hasUnread = ({ chat, answered }: Project) =>
  chat.slice(answered).some((message) => message.who === 'you');
