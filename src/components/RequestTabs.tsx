import clsx from "clsx";
import { useStore } from "../store";

function MethodTint({ method }: { method: string }) {
  const color =
    {
      GET: "var(--method-get)",
      POST: "var(--method-post)",
      PUT: "var(--method-put)",
      PATCH: "var(--method-patch)",
      DELETE: "var(--method-delete)",
      OPTIONS: "var(--method-options)",
      HEAD: "var(--method-head)",
    }[method.toUpperCase()] ?? "var(--text-muted)";
  return (
    <span
      className="shrink-0 text-[var(--font-size-xs)] font-semibold"
      style={{ color }}
    >
      {method.toUpperCase()}
    </span>
  );
}

export function RequestTabs() {
  const tabs = useStore((s) => s.tabs);
  const activeTabId = useStore((s) => s.activeTabId);
  const activateTab = useStore((s) => s.activateTab);
  const closeTab = useStore((s) => s.closeTab);

  if (tabs.length === 0) return null;

  return (
    <div className="flex shrink-0 items-stretch gap-0.5 overflow-x-auto border-b border-[var(--border)] bg-[var(--bg-surface)] px-1 pt-1">
      {tabs.map((tab) => {
        const active = tab.id === activeTabId;
        return (
          <div
            key={tab.id}
            className={clsx(
              "group flex max-w-[12rem] items-center gap-1.5 rounded-t border border-b-0 px-2 py-1.5",
              active
                ? "border-[var(--border)] bg-[var(--bg-panel)] text-[var(--text)]"
                : "border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]",
            )}
          >
            <button
              type="button"
              onClick={() => activateTab(tab.id)}
              className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
              title={tab.path ?? tab.draft.name}
            >
              <MethodTint method={tab.draft.method} />
              <span className="truncate text-[var(--font-size-sm)]">
                {tab.dirty ? "• " : ""}
                {tab.draft.name || "Untitled"}
              </span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                closeTab(tab.id);
              }}
              className={clsx(
                "flex h-4 w-4 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg)] hover:text-[var(--text)]",
                active ? "opacity-100" : "opacity-0 group-hover:opacity-100",
              )}
              title="Close tab"
              aria-label={`Close ${tab.draft.name}`}
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
