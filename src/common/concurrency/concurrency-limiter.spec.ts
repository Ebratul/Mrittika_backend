import { describe, expect, it } from 'vitest';

import { ConcurrencyLimiter } from './concurrency-limiter.js';

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const full = () => new Error('full');

describe('ConcurrencyLimiter', () => {
  it('runs up to maxActive tasks at once and queues the rest in order', async () => {
    const limiter = new ConcurrencyLimiter(2, 5, full);
    const gates = [deferred(), deferred(), deferred(), deferred()];
    const started: number[] = [];
    const runs = gates.map((gate, index) =>
      limiter.run(async () => {
        started.push(index);
        await gate.promise;
        return index;
      }),
    );
    await Promise.resolve();
    expect(started).toEqual([0, 1]);
    expect(limiter.activeCount).toBe(2);
    expect(limiter.waitingCount).toBe(2);

    gates[1]?.resolve();
    await runs[1];
    await Promise.resolve();
    expect(started).toEqual([0, 1, 2]);
    expect(limiter.activeCount).toBe(2);

    for (const gate of gates) gate.resolve();
    await expect(Promise.all(runs)).resolves.toEqual([0, 1, 2, 3]);
    expect(limiter.activeCount).toBe(0);
    expect(limiter.waitingCount).toBe(0);
  });

  it('refuses work beyond the queue without starting it', async () => {
    const limiter = new ConcurrencyLimiter(1, 1, full);
    const gate = deferred();
    let ran = 0;
    const task = async () => {
      ran += 1;
      await gate.promise;
    };
    const first = limiter.run(task);
    const second = limiter.run(task);
    await expect(limiter.run(task)).rejects.toThrow('full');
    gate.resolve();
    await Promise.all([first, second]);
    expect(ran).toBe(2);
  });

  it('frees the slot when a task throws', async () => {
    const limiter = new ConcurrencyLimiter(1, 0, full);
    await expect(limiter.run(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    await expect(limiter.run(() => Promise.resolve('ok'))).resolves.toBe('ok');
  });

  it('never lets a newcomer overtake a waiting task when a slot is handed over', async () => {
    const limiter = new ConcurrencyLimiter(1, 2, full);
    const gate = deferred();
    const order: string[] = [];
    const first = limiter.run(async () => {
      await gate.promise;
      order.push('first');
    });
    const queued = limiter.run(() => {
      order.push('queued');
      return Promise.resolve();
    });
    gate.resolve();
    await first;
    const late = limiter.run(() => {
      order.push('late');
      return Promise.resolve();
    });
    await Promise.all([queued, late]);
    expect(order).toEqual(['first', 'queued', 'late']);
  });
});
