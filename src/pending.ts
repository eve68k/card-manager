import { useRef, useState } from "react";

export type PendingTask<K extends string> = {
  pendingKey: K | null;
  isPending: (key: K) => boolean;
  run: (key: K, task: () => Promise<unknown>) => Promise<void>;
};

export function usePendingTask<K extends string = string>(): PendingTask<K> {
  const [pendingKey, setPendingKey] = useState<K | null>(null);
  const running = useRef(false);

  const run = async (key: K, task: () => Promise<unknown>) => {
    if (running.current) return;
    running.current = true;
    setPendingKey(key);
    try {
      await task();
    } finally {
      running.current = false;
      setPendingKey(null);
    }
  };

  return { pendingKey, isPending: (key) => pendingKey === key, run };
}
