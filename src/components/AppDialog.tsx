import { useEffect, useRef, useState } from "react";

type PromptProps = {
  open: boolean;
  title: string;
  label?: string;
  initial?: string;
  confirmLabel?: string;
  onClose: () => void;
  onSubmit: (value: string) => void;
};

export function PromptDialog({
  open,
  title,
  label = "Name",
  initial = "",
  confirmLabel = "Create",
  onClose,
  onSubmit,
}: PromptProps) {
  const [value, setValue] = useState(initial);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setValue(initial);
    const t = window.setTimeout(() => inputRef.current?.select(), 0);
    return () => window.clearTimeout(t);
  }, [open, initial]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function submit() {
    const trimmed = value.trim();
    if (!trimmed) return;
    onSubmit(trimmed);
  }

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-6"
      style={{ background: "var(--modal-backdrop)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        className="w-full max-w-md rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg-elevated)]"
        style={{ boxShadow: "var(--shadow-md)" }}
        role="dialog"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="border-b border-[var(--border)] px-4 py-3 text-[var(--font-size-md)] font-medium">
          {title}
        </div>
        <div className="space-y-3 p-4">
          <label className="block space-y-1 text-[var(--font-size-sm)] text-[var(--text-muted)]">
            {label}
            <input
              ref={inputRef}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") submit();
              }}
              className="field w-full px-3 py-2 text-[var(--text)]"
              autoFocus
            />
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="btn-secondary px-3 py-1.5">
              Cancel
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={!value.trim()}
              className="btn-primary px-3 py-1.5 disabled:opacity-50"
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

type ConfirmProps = {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Delete",
  danger = true,
  onClose,
  onConfirm,
}: ConfirmProps) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-6"
      style={{ background: "var(--modal-backdrop)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        className="w-full max-w-md rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg-elevated)]"
        style={{ boxShadow: "var(--shadow-md)" }}
        role="dialog"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="border-b border-[var(--border)] px-4 py-3 text-[var(--font-size-md)] font-medium">
          {title}
        </div>
        <div className="space-y-4 p-4">
          <p className="text-[var(--font-size-sm)] text-[var(--text-muted)]">{message}</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="btn-secondary px-3 py-1.5">
              Cancel
            </button>
            <button
              type="button"
              onClick={onConfirm}
              className={
                danger
                  ? "rounded-[var(--radius)] border border-[var(--danger)] bg-[var(--danger)] px-3 py-1.5 text-[var(--text-on-accent)]"
                  : "btn-primary px-3 py-1.5"
              }
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
