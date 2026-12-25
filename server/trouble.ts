/** Something the user should know about. The message says what happened and what to do next. */
export class Trouble extends Error {}

export class OutOfEnergy extends Trouble {
  readonly resetsAt: number | null;
  constructor(resetsAt: number | null) {
    super('Your Claude plan has reached its limit.');
    this.resetsAt = resetsAt;
  }
}
