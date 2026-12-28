/** What the factory knows about one project. Shared by the server and the interface. */

import { CREWS, type DeveloperId, type Effort, type Kind, type RoleId, type Seat } from './crews.ts';

export type Stage =
  | 'research'
  | 'spec'
  | 'plan'
  | 'stack'
  | 'meeting'
  | 'split'
  | 'art'
  | 'build'
  | 'check'
  | 'demo'
  | 'done';

/** The art style, and how well the crew can make it. */
export type Style = {
  wanted: string;
  chosenBy: 'person' | 'team';
  fit: 'strong' | 'partly' | 'weak';
  why: string;
  /** What the crew can do well instead. Empty when the fit is strong. */
  closest: string;
};

export type Proposal = {
  summary: string;
  features: string[];
  leftOut: string[];
  /** Games only: what the player does, the goal, and how it gets harder. */
  play: string[];
  screens: string[];
  /** Colours, type and mood, exact enough for the developers to follow. */
  look: string[];
  /** Games only. Null until the design is done, and in specs from before the crew talked about styles. */
  style: Style | null;
  stack: { part: string; choice: string; why: string }[];
  build: string[];
};

export type Issue = { title: string; details: string; owner: DeveloperId };
export type Task = Issue & { kind: 'feat' | 'fix'; done: boolean };

/** A 3D model the crew made. `name` is its file name, without the ending. */
/** How a game shows its models, so the art room can show them the same way. */
export type GameLook = {
  /** Light in a few flat steps, as in a cartoon. */
  toon?: boolean;
  /** How many screen pixels one game pixel is wide. */
  pixelate?: number;
  sky?: string;
  ground?: string;
};

export type Model = {
  name: string;
  description: string;
  pictureAt: number;
  /** Whether there is a picture of this version beside the user's own picture. */
  isCompared?: boolean;
  /** The names of its animations, for characters. */
  animations?: string[];
  stage?: GameLook;
};

/** `files` are the names of files that came with the message. */
export type Message = { who: Seat; text: string; files?: string[] };

/** A model the user approves in the art room. Its picture is in the build's models, under the same name. */
export type ArtPiece = {
  name: string;
  title: string;
  /** What it should be, from the CTO. */
  details: string;
  status: 'waiting' | 'ready' | 'approved';
  /** The picture of the version the user approved last. */
  approvedAt?: number;
  /** The artist is on it right now. */
  making: boolean;
  /** Between the user and the artist, about this model only. */
  chat: Message[];
  /** How many of those messages the artist has already read. */
  answered: number;
};

/** Something the user approves that is made together with others like it. */
type MadePiece = Omit<ArtPiece, 'approvedAt'> & {
  /** Changes whenever the piece itself does. */
  print: string;
  madeAt: number | null;
  /** The version the user approved last. */
  approvedAt?: number;
};

/** A sound or a piece of music, from the sound room. */
export type SoundPiece = MadePiece & {
  kind: 'effect' | 'music';
  /** In sounds/: the versions of an effect, or the layers of music that play together. */
  files: string[];
};

/** A screen of the game, such as the start or what is shown during play. */
export type ScreenPiece = MadePiece;

export type Build = {
  /** The official Docker image the app runs in. */
  image: string;
  tasks: Task[];
  /** How many times the finished work has been checked since the user last asked for something. */
  round: number;
  tested: boolean;
  reviewed: boolean;
  /** Problems found in this round. Any still here at the demo were not fixed in time. */
  issues: Issue[];
  /** The file name of the Windows game, for games that have one. */
  windowsGame?: string;
  /** Only games made with Godot have them. */
  models?: Model[];
  /** The models to approve before the game is built around them. The main character comes first. */
  art?: ArtPiece[];
  /** The user lets the artist finish the models without them. */
  artAlone?: boolean;
  sounds?: SoundPiece[];
  /** The user lets the Sound Designer finish without them. */
  soundsAlone?: boolean;
  screens?: ScreenPiece[];
  screensAlone?: boolean;
  /** When the latest screenshot was taken. */
  pictureAt: number | null;
};

export type JobName =
  | 'research'
  | 'spec'
  | 'plan'
  | 'design'
  | 'opinion'
  | 'sample'
  | 'settle'
  | 'reply'
  | 'split'
  | 'model'
  | 'sound'
  | 'screens'
  | 'build'
  | 'fix'
  | 'test'
  | 'review'
  | 'demoReply';

/** What is known about how long a running job will take. */
export type Pace = {
  name: JobName;
  effort: Effort;
  /** In milliseconds, like Date.now(). */
  started: number;
  /** How many seconds jobs like this took before, shortest first. */
  before: number[];
  /** This worker hasn't finished enough jobs like this to know. */
  isGuess: boolean;
};

export type StopReason =
  /** Limits of the Claude plan. */
  | 'session'
  | 'week'
  | 'plan'
  /** More than Claude can keep in mind during one job. */
  | 'memory'
  | 'time'
  | 'account'
  | 'service'
  | 'other';

/** Why work stopped. With `retryAt`, in seconds, it goes on by itself. */
export type Stop = { reason: StopReason; message: string; retryAt: number | null };

export type Worker = {
  status: 'idle' | 'working' | 'done' | 'stuck';
  doing: string;
  log: string[];
  /** Only while they are on a job. */
  pace?: Pace;
  /** Only while they are stuck. */
  stop?: Stop;
};

/** `account` is a GitHub account signed in on this PC, or null for the one `accountFor` picks. */
export type RepoChoice = { url: string; account: string | null };

/** The repository's owner if they are signed in here, otherwise the first account. */
export function accountFor({ url, account }: RepoChoice, accounts: string[]) {
  const owner = /^https:\/\/github\.com\/([^/]+)/.exec(url)?.[1]?.toLowerCase();
  return account ?? accounts.find((name) => name.toLowerCase() === owner) ?? accounts[0] ?? null;
}

/** A small scene that shows the art style before the game is built. */
export type Sample = {
  status: 'working' | 'ready' | 'failed';
  /** When the last finished picture was made. */
  pictureAt: number | null;
  /** Why the last try failed. */
  problem?: string;
};

/** A file the user gave the team. */
export type GivenFile = { name: string; kind: 'picture' | 'model' | 'sound' | 'font' };

export type Project = {
  id: string;
  kind: Kind;
  created: number;
  name: string;
  idea: string;
  /** Games only: the art style picked on the first page. Null means the team chooses. */
  style: string | null;
  findings: string[];
  proposal: Proposal | null;
  /** Whether each adviser agrees with the CTO's stack. */
  opinions: Partial<Record<DeveloperId, boolean>>;
  stackSettled: boolean;
  version: number;
  approved: boolean;
  folder: string | null;
  build: Build | null;
  shipped: boolean;
  repo: (RepoChoice & { pushed: boolean }) | null;
  files: GivenFile[];
  /** Games only. */
  sample: Sample | null;
  chat: Message[];
  /** How many chat messages the team has already read. */
  answered: number;
  workers: Record<RoleId, Worker>;
  /** Set when nothing can go on. `who` is the worker it stopped, if it was one. */
  problem: (Stop & { who: RoleId | null }) | null;
};

/** How much of the Claude plan is left, from 0 to 1, in its fullest limit window. */
export type Energy = { left: number; resetsAt: number | null };

export const MOST_WORKERS = 4;

export type Settings = {
  /** Where new projects are saved. Existing projects stay where they are. */
  workspace: string;
  workersAtOnce: number;
  /** Whether games get a sample picture by themselves. */
  samples: boolean;
  effort: Record<RoleId, Effort>;
};

export type Snapshot = {
  projects: Project[];
  energy: Energy | null;
  settings: Settings;
  /** Whether this PC can show a window to pick a folder. */
  canChooseFolder: boolean;
};

export function stageOf(p: Project): Stage {
  const { proposal, build } = p;
  if (p.findings.length === 0) return 'research';
  if (!proposal) return 'spec';
  if (!proposal.stack.length || !proposal.build.length || !proposal.screens.length) return 'plan';
  if (!p.stackSettled) return 'stack';
  if (!p.approved) return 'meeting';
  if (!build) return 'split';
  const reviewed = [...(build.art ?? []), ...(build.sounds ?? []), ...(build.screens ?? [])];
  if (reviewed.some(({ status }) => status !== 'approved')) return 'art';
  if (build.tasks.some((task) => !task.done)) return 'build';
  if (!build.tested || !build.reviewed) return 'check';
  return p.shipped ? 'done' : 'demo';
}

export const hasUnread = ({ chat, answered }: Pick<Project, 'chat' | 'answered'>) =>
  chat.slice(answered).some((message) => message.who === 'you');

/**
 * What the artist does next in the art room. The first model sets the style, so the others wait until the
 * user likes it. Null means the artist waits for the user.
 */
export function nextPiece({ art = [], artAlone }: Build): ArtPiece | null {
  const asked = art.find(hasUnread);
  if (asked) return asked;
  const styleIsClear = artAlone || art.every(({ status }) => status === 'waiting') || art.some(({ status }) => status === 'approved');
  return (styleIsClear && art.find(({ status }) => status === 'waiting')) || null;
}

/**
 * What the Sound Designer does next: all effects that are due in one go, or the music. Whatever the user wrote
 * about comes first.
 */
export function nextSounds({ sounds = [] }: Build): SoundPiece[] {
  const due = sounds.filter((piece) => piece.status === 'waiting' || hasUnread(piece));
  const first = due.find(hasUnread) ?? due.find(({ kind }) => kind === 'effect') ?? due[0];
  return due.filter(({ kind }) => kind === first?.kind);
}

/** What the UI Designer does next: every screen that is due, in one go, so they belong together. */
export const nextScreens = ({ screens = [] }: Build): ScreenPiece[] =>
  screens.filter((piece) => piece.status === 'waiting' || hasUnread(piece));

type Reviewed = Pick<ArtPiece, 'status' | 'making' | 'chat' | 'answered'>;

/** Finished, and waiting for the user to approve it or ask for a change. */
export const isReadyForYou = (piece: Reviewed) => piece.status === 'ready' && !piece.making && !hasUnread(piece);

/** Who sits around the table when this project next has a meeting. */
export function guestsOf({ kind, approved, sample }: Project): RoleId[] {
  const { host, designer, advisers } = CREWS[kind];
  const guests: RoleId[] = approved
    ? [host, 'cto', ...advisers, 'test', 'review']
    : ['research', 'pm', 'cto', designer, ...advisers];
  // The artist makes the sample at their own desk.
  return sample?.status === 'working' ? guests.filter((id) => id !== 'art') : guests;
}

/** The team is waiting in the meeting room. */
export const isMeeting = (p: Project) => ['meeting', 'demo'].includes(stageOf(p));
