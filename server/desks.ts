/** Lets a few workers work at once. The others wait in line. */
export class Desks {
  #count: number;
  #busy = 0;
  readonly #line: (() => void)[] = [];

  constructor(count: number) {
    this.#count = count;
  }

  /** With fewer desks, workers who already sit down finish first. */
  set count(count: number) {
    this.#count = count;
    this.#seatNext();
  }

  async use<T>(work: () => Promise<T>, onWait: () => void): Promise<T> {
    if (this.#busy < this.#count) this.#busy++;
    else {
      onWait();
      await new Promise<void>((resolve) => this.#line.push(resolve));
    }
    try {
      return await work();
    } finally {
      this.#busy--;
      this.#seatNext();
    }
  }

  #seatNext() {
    while (this.#busy < this.#count && this.#line.length > 0) {
      this.#busy++;
      this.#line.shift()!();
    }
  }
}
