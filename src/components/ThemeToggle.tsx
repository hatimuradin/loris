import { useStore } from "../store";

export function ThemeToggle() {
  const themeMode = useStore((s) => s.themeMode);
  const setTheme = useStore((s) => s.setTheme);

  return (
    <div
      role="group"
      aria-label="Theme"
      className="inline-flex rounded-[var(--radius)] border border-[var(--border-strong)] bg-[var(--bg)] p-0.5"
    >
      <button
        type="button"
        onClick={() => setTheme("light")}
        aria-pressed={themeMode === "light"}
        className={`rounded-[calc(var(--radius)-2px)] px-2.5 py-1 text-[var(--font-size-xs)] ${
          themeMode === "light"
            ? "bg-[var(--bg-surface)] font-medium text-[var(--text)]"
            : "text-[var(--text-muted)] hover:text-[var(--text)]"
        }`}
      >
        light
      </button>
      <button
        type="button"
        onClick={() => setTheme("dark")}
        aria-pressed={themeMode === "dark"}
        className={`rounded-[calc(var(--radius)-2px)] px-2.5 py-1 text-[var(--font-size-xs)] ${
          themeMode === "dark"
            ? "bg-[var(--bg-surface)] font-medium text-[var(--text)]"
            : "text-[var(--text-muted)] hover:text-[var(--text)]"
        }`}
      >
        dark
      </button>
    </div>
  );
}
