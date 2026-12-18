const MAX_CONCURRENT_UPLOADS = 3;

export function withTimeout<Result>(
  job: AbortController,
  timeoutMs: number,
  operation: () => Promise<Result>,
): Promise<Result> {
  const { signal } = job;
  const timer = setTimeout(
    () => job.abort(new DOMException("Request timed out", "TimeoutError")),
    timeoutMs,
  );

  let cancel: () => void;

  return new Promise<Result>((resolve, reject) => {
    cancel = () => reject(signal.reason);
    signal.addEventListener("abort", cancel, { once: true });
    signal.throwIfAborted();
    operation().then(resolve, reject);
  }).finally(() => {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  });
}

export class UploadQueue {
  private active = 0;
  private waiting = new Set<() => void>();

  async run<Result>(signal: AbortSignal, operation: () => Promise<Result>) {
    signal.throwIfAborted();

    if (this.active >= MAX_CONCURRENT_UPLOADS) {
      await new Promise<void>((resolve, reject) => {
        const start = () => {
          signal.removeEventListener("abort", cancel);
          resolve();
        };

        const cancel = () => {
          this.waiting.delete(start);
          reject(signal.reason);
        };

        signal.addEventListener("abort", cancel, { once: true });
        this.waiting.add(start);
      });
    } else {
      this.active++;
    }

    try {
      signal.throwIfAborted();
      return await operation();
    } finally {
      const next = this.waiting.values().next().value;

      if (next) {
        this.waiting.delete(next);
        next();
      } else {
        this.active--;
      }
    }
  }
}
