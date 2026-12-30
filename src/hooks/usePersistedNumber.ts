import { useCallback, useState } from "react";

export function usePersistedNumber(key: string, fallback: number) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw == null) return fallback;
      const n = Number(raw);
      return Number.isFinite(n) ? n : fallback;
    } catch {
      return fallback;
    }
  });

  const set = useCallback(
    (next: number | ((prev: number) => number)) => {
      setValue((prev) => {
        const resolved = typeof next === "function" ? next(prev) : next;
        try {
          localStorage.setItem(key, String(resolved));
        } catch {
          /* ignore quota */
        }
        return resolved;
      });
    },
    [key],
  );

  return [value, set] as const;
}
