/** Minimal concurrency-limited task queue with cancellation. */

export interface QueueController {
  readonly inFlight: number;
  cancel(): void;
  cancelled(): boolean;
}

export async function runLimited<T>(
  tasks: readonly (() => Promise<T>)[],
  concurrency: number,
  onProgress?: (done: number, total: number) => void,
  ctrl?: QueueController
): Promise<(T | Error)[]> {
  const results = new Array<T | Error>(tasks.length);
  let next = 0, done = 0;
  const total = tasks.length;
  async function worker(): Promise<void> {
    while (true) {
      if (ctrl?.cancelled()) return;
      const i = next++;
      if (i >= total) return;
      try {
        results[i] = await tasks[i]();
      } catch (e) {
        results[i] = e instanceof Error ? e : new Error(String(e));
      }
      done++;
      onProgress?.(done, total);
    }
  }
  const workers: Promise<void>[] = [];
  const n = Math.max(1, Math.min(concurrency, total));
  for (let w = 0; w < n; w++) workers.push(worker());
  await Promise.all(workers);
  return results;
}

export function makeController(): QueueController {
  let cancelled = false;
  let inFlight = 0;
  return {
    get inFlight() { return inFlight; },
    cancel() { cancelled = true; },
    cancelled() { return cancelled; }
  };
}
