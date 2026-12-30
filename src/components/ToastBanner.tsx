import { useEffect } from "react";
import { useStore } from "../store";

export function ToastBanner() {
  const toast = useStore((s) => s.toast);
  const clearToast = useStore((s) => s.clearToast);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => clearToast(), 2200);
    return () => window.clearTimeout(id);
  }, [toast, clearToast]);

  if (!toast) return null;

  return (
    <div className="pointer-events-none fixed top-3 left-1/2 z-50 -translate-x-1/2">
      <div className="pointer-events-auto rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-2 text-[var(--font-size-sm)] text-[var(--text)] shadow-md"
        style={{ boxShadow: "var(--shadow-md)" }}
      >
        {toast}
      </div>
    </div>
  );
}
