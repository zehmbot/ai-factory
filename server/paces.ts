/** How long jobs take, learned from the ones the crew has finished on this PC. */

import type { DatabaseSync } from 'node:sqlite';
import type { Effort, Kind, RoleId } from './crews.ts';
import type { JobName, Pace } from './project.ts';

const RECENT = 12;
/** With fewer finished jobs than this, the first guesses still count. */
const ENOUGH = 5;

/** Seconds, measured while the first apps and games were built. The sample, the models, the sounds and the screens are plain guesses. */
const USUAL = {
  research: [13, 14, 15],
  spec: [4, 4, 5],
  plan: [6, 9, 13],
  design: [4, 8, 8],
  opinion: [4, 5, 5],
  sample: [120, 180, 240, 360],
  settle: [6, 9, 13],
  reply: [5, 8, 12],
  split: [31, 44],
  model: [120, 180, 240, 360],
  sound: [120, 180, 240],
  screens: [240, 360, 480],
  demoReply: [10, 20, 30],
  fix: [40, 45],
  test: [34, 35, 36, 43],
  review: [21, 32, 33, 67],
};
const FIRST_GUESSES: Record<Kind, Record<JobName, number[]>> = {
  web: { ...USUAL, build: [37, 75, 76, 216] },
  game: { ...USUAL, build: [95, 142, 164, 284, 402] },
};

type Job = { kind: Kind; role: RoleId; name: JobName; effort: Effort };

export class Paces {
  readonly #db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.#db = db;
    db.exec('create table if not exists pace (kind text, role text, job text, effort text, seconds real)');
  }

  /** The pace of a job that starts now. */
  start({ kind, role, name, effort }: Job): Pace {
    const rows = this.#db
      .prepare(
        'select seconds from pace where kind = ? and role = ? and job = ? and effort = ? order by rowid desc limit ?',
      )
      .all(kind, role, name, effort, RECENT);
    const finished = rows.map((row) => Number(row.seconds));
    const isGuess = finished.length < ENOUGH;
    const before = isGuess ? [...finished, ...FIRST_GUESSES[kind][name]] : finished;
    return { name, effort, started: Date.now(), before: before.toSorted((a, b) => a - b), isGuess };
  }

  finish(kind: Kind, role: RoleId, { name, effort, started }: Pace) {
    const seconds = (Date.now() - started) / 1000;
    this.#db.prepare('insert into pace values (?, ?, ?, ?, ?)').run(kind, role, name, effort, seconds);
  }
}
