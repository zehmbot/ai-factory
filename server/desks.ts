/** Lets a few workers work at once. The others wait in line. */
export class Desks {
  #free: number;
  readonly #line: (() => void)[] = [];

  constructor(count: number) {
    this.#free = count;
  }

  async use<T>(work: () => Promise<T>, onWait: () => void): Promise<T> {
    if (this.#free === 0) {
      onWait();
      await new Promise<void>((resolve) => this.#line.push(resolve));
    } else {
      this.#free--;
    }
    try {
      return await work();
    } finally {
      const next = this.#line.shift();
      if (next) next();
      else this.#free++;
    }
  }
}
