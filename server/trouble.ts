import type { StopReason } from './project.ts';

/** Something the user should know about. The message says what happened and what to do next. */
export class Trouble extends Error {
  readonly reason: StopReason;
  constructor(message: string, reason: StopReason = 'other') {
    super(message);
    this.reason = reason;
  }
}

const USED_UP = {
  session: 'You used up your current Claude session. A new one starts every five hours.',
  week: 'You used up what your Claude plan allows for this week.',
  plan: 'You used up what your Claude plan allows for now.',
};

/** The Claude plan is used up. Work can go on once it resets. */
export class OutOfEnergy extends Trouble {
  readonly resetsAt: number | null;
  constructor(resetsAt: number | null, limit: keyof typeof USED_UP = 'plan') {
    super(USED_UP[limit], limit);
    this.resetsAt = resetsAt;
  }
}
