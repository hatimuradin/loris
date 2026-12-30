import { useEffect, useRef } from "react";

export type ContextMenuItem =
  | { kind: "item"; label: string; danger?: boolean; disabled?: boolean; onClick: () => void }
  | { kind: "sep" }
  | {
      kind: "submenu";
      label: string;
      disabled?: boolean;
      children: { label: string; onClick: () => void; disabled?: boolean }[];
    };

type Props = {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
};

export function ContextMenu({ x, y, items, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [onClose]);

  const maxX = typeof window !== "undefined" ? window.innerWidth - 220 : x;
  const maxY = typeof window !== "undefined" ? window.innerHeight - 280 : y;
  const left = Math.min(x, maxX);
  const top = Math.min(y, maxY);

  return (
    <div
      ref={ref}
      className="fixed z-[100] min-w-[180px] rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg-elevated)] py-1 text-[var(--font-size-sm)]"
      style={{ left, top, boxShadow: "var(--shadow-md)" }}
      role="menu"
    >
      {items.map((item, i) => {
        if (item.kind === "sep") {
          return (
            <div
              key={`sep-${i}`}
              className="my-1 border-t border-[var(--border)]"
            />
          );
        }
        if (item.kind === "submenu") {
          return (
            <div key={`sub-${i}`} className="relative group">
              <div
                className={`flex cursor-default items-center justify-between px-3 py-1.5 ${
                  item.disabled
                    ? "opacity-40"
                    : "hover:bg-[var(--bg-hover)]"
                }`}
              >
                <span>{item.label}</span>
                <span className="text-[var(--text-muted)]">›</span>
              </div>
              {!item.disabled && (
                <div className="absolute top-0 left-full hidden min-w-[160px] rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg-elevated)] py-1 group-hover:block"
                  style={{ boxShadow: "var(--shadow-md)" }}
                >
                  {item.children.map((child, j) => (
                    <button
                      key={j}
                      type="button"
                      disabled={child.disabled}
                      className="block w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] disabled:opacity-40"
                      onClick={() => {
                        child.onClick();
                        onClose();
                      }}
                    >
                      {child.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        }
        return (
          <button
            key={`item-${i}`}
            type="button"
            disabled={item.disabled}
            className={`block w-full px-3 py-1.5 text-left disabled:opacity-40 ${
              item.danger
                ? "text-[var(--danger)] hover:bg-[var(--danger)]/10"
                : "hover:bg-[var(--bg-hover)]"
            }`}
            onClick={() => {
              item.onClick();
              onClose();
            }}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
