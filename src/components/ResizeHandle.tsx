import { useEffect, useRef, useState } from "react";
import clsx from "clsx";

type Props = {
  /** vertical = drag left/right (sidebar / columns); horizontal = drag up/down */
  orientation: "vertical" | "horizontal";
  onDelta: (deltaPx: number) => void;
  onDragEnd?: () => void;
  className?: string;
};

/**
 * Thin draggable splitter. Keeps hit area wider than the visible line.
 */
export function ResizeHandle({
  orientation,
  onDelta,
  onDragEnd,
  className,
}: Props) {
  const dragging = useRef(false);
  const last = useRef(0);
  const [active, setActive] = useState(false);

  useEffect(() => {
    function onMove(e: PointerEvent) {
      if (!dragging.current) return;
      const pos = orientation === "vertical" ? e.clientX : e.clientY;
      const delta = pos - last.current;
      last.current = pos;
      if (delta !== 0) onDelta(delta);
    }
    function onUp() {
      if (!dragging.current) return;
      dragging.current = false;
      setActive(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      onDragEnd?.();
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [onDelta, onDragEnd, orientation]);

  const isVertical = orientation === "vertical";

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      tabIndex={0}
      className={clsx(
        "group relative z-20 shrink-0 touch-none",
        isVertical
          ? "w-1 cursor-col-resize"
          : "h-1 cursor-row-resize",
        className,
      )}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        dragging.current = true;
        last.current = isVertical ? e.clientX : e.clientY;
        setActive(true);
        document.body.style.cursor = isVertical ? "col-resize" : "row-resize";
        document.body.style.userSelect = "none";
      }}
      onDoubleClick={() => {
        // Consumers can listen via onDragEnd after a no-op; leave for future reset.
      }}
    >
      <div
        className={clsx(
          "absolute bg-[var(--border)] transition-colors group-hover:bg-[var(--accent-strong)]",
          active && "bg-[var(--accent-strong)]",
          isVertical
            ? "inset-y-0 left-1/2 w-px -translate-x-1/2 group-hover:w-0.5"
            : "inset-x-0 top-1/2 h-px -translate-y-1/2 group-hover:h-0.5",
        )}
      />
      {/* Wider invisible hit target */}
      <div
        className={clsx(
          "absolute",
          isVertical
            ? "-inset-y-0 -left-1 -right-1"
            : "-inset-x-0 -top-1 -bottom-1",
        )}
      />
    </div>
  );
}
