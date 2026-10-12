export interface AutosaveController<T> {
  schedule(value: T): void;
  flush(): Promise<void>;
  cancel(): void;
}

export function createAutosave<T>(save: (value: T) => Promise<void>, delayMs = 600): AutosaveController<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: T | undefined;
  return {
    schedule(value) {
      pending = value;
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(() => {
        const next = pending;
        pending = undefined;
        timer = undefined;
        if (next !== undefined) void save(next);
      }, delayMs);
    },
    async flush() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      const next = pending;
      pending = undefined;
      if (next !== undefined) await save(next);
    },
    cancel() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      pending = undefined;
    },
  };
}
