/**
 * Runs at most `maxActive` tasks at once in this process; up to `maxWaiting` more wait their turn in order.
 * Beyond that `run` rejects with the error from `onFull` without starting the task, so a burst of expensive
 * work (image decodes, PDF renders) is refused early instead of holding memory until it times out.
 */
export class ConcurrencyLimiter {
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    private readonly maxActive: number,
    private readonly maxWaiting: number,
    private readonly onFull: () => Error,
  ) {}

  get activeCount(): number {
    return this.active;
  }

  get waitingCount(): number {
    return this.waiting.length;
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      return await task();
    } finally {
      this.release();
    }
  }

  private acquire(): Promise<void> {
    if (this.active < this.maxActive) {
      this.active += 1;
      return Promise.resolve();
    }
    if (this.waiting.length >= this.maxWaiting) return Promise.reject(this.onFull());
    // The releasing task hands its slot over directly (see release), so `active` never drops in between
    // and a newcomer cannot overtake the queue.
    return new Promise<void>((resolve) => this.waiting.push(resolve));
  }

  private release(): void {
    const next = this.waiting.shift();
    if (next) next();
    else this.active -= 1;
  }
}
