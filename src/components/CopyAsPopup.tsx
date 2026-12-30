import { useEffect, useMemo, useRef, useState } from "react";
import * as api from "../lib/api";
import {
  exportRequest,
  fromDraft,
  type ExportFormat,
  type ExportLanguage,
  type ResolvedRequest,
} from "../lib/exportRequest";
import { useStore } from "../store";

type Props = {
  open: boolean;
  onClose: () => void;
};

const FORMATS: { id: ExportFormat; label: string }[] = [
  { id: "curl", label: "curl" },
  { id: "httpie", label: "HTTPie" },
  { id: "wget", label: "wget" },
];

export function CopyAsPopup({ open, onClose }: Props) {
  const draft = useStore((s) => s.draft);
  const project = useStore((s) => s.project);
  const activeEnvPath = useStore((s) => s.activeEnvPath);
  const showToast = useStore((s) => s.showToast);
  const setError = useStore((s) => s.setError);
  const panelRef = useRef<HTMLDivElement>(null);

  const [format, setFormat] = useState<ExportFormat>("curl");
  const [language, setLanguage] = useState<ExportLanguage>("shell");
  const [interpolate, setInterpolate] = useState(false);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    async function build() {
      setBusy(true);
      try {
        let resolved: ResolvedRequest = fromDraft(draft);
        if (interpolate && project) {
          const headersFlat = draft.headers.flatMap((h) => [h.key, h.value]);
          const queryFlat = draft.query.flatMap((q) => [q.key, q.value]);
          const texts = [
            draft.url,
            draft.body.content,
            ...headersFlat,
            ...queryFlat,
          ];
          const out = await api.interpolateTexts(
            project.root,
            activeEnvPath,
            texts,
          );
          let i = 0;
          const url = out[i++];
          const bodyContent = out[i++];
          const headers = draft.headers.map((h) => ({
            ...h,
            key: out[i++],
            value: out[i++],
          }));
          const query = draft.query.map((q) => ({
            ...q,
            key: out[i++],
            value: out[i++],
          }));
          resolved = {
            method: draft.method,
            url,
            headers,
            query,
            body: { type: draft.body.type, content: bodyContent },
          };
        }
        const code = exportRequest(resolved, format, language);
        if (!cancelled) setPreview(code);
      } catch (e) {
        if (!cancelled) {
          setPreview(`// ${String(e)}`);
          setError(String(e));
        }
      } finally {
        if (!cancelled) setBusy(false);
      }
    }

    void build();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    draft,
    format,
    language,
    interpolate,
    project,
    activeEnvPath,
    setError,
  ]);

  const title = useMemo(() => {
    if (language === "javascript") return "JavaScript (fetch)";
    if (language === "python") return "Python (requests)";
    return `${format} · shell`;
  }, [format, language]);

  if (!open) return null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(preview);
      showToast(`Copied ${title}`);
      onClose();
    } catch (e) {
      setError(String(e));
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-6"
      style={{ background: "var(--modal-backdrop)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        ref={panelRef}
        className="flex max-h-[min(85vh,40rem)] w-full max-w-2xl flex-col rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg-elevated)]"
        style={{ boxShadow: "var(--shadow-md)" }}
        role="dialog"
        aria-label="Copy as"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3">
          <div className="min-w-0 flex-1 text-[var(--font-size-md)] font-medium">
            Copy as
          </div>
          <button
            type="button"
            onClick={() => void copy()}
            disabled={busy || !preview}
            className="flex h-8 w-8 items-center justify-center rounded border border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent-text)] disabled:opacity-40"
            title="Copy to clipboard"
            aria-label="Copy to clipboard"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <rect x="9" y="9" width="13" height="13" rx="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          </button>
        </div>

        <div className="space-y-3 border-b border-[var(--border)] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {FORMATS.map((f) => {
              const selected = format === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFormat(f.id)}
                  className={`rounded px-3 py-1.5 text-[var(--font-size-sm)] ${
                    selected
                      ? "bg-[var(--accent-soft)] text-[var(--accent-text)] ring-1 ring-[var(--accent-strong)]"
                      : "border border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
            <div className="ml-auto">
              <label className="flex items-center gap-2 text-[var(--font-size-sm)] text-[var(--text-muted)]">
                Language
                <select
                  value={language}
                  onChange={(e) =>
                    setLanguage(e.target.value as ExportLanguage)
                  }
                  className="field px-2 py-1.5 text-[var(--text)]"
                >
                  <option value="shell">Shell</option>
                  <option value="javascript">JavaScript</option>
                  <option value="python">Python</option>
                </select>
              </label>
            </div>
          </div>
          <label className="flex items-center gap-2 text-[var(--font-size-sm)]">
            <input
              type="checkbox"
              checked={interpolate}
              onChange={(e) => setInterpolate(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Interpolate vars / secrets
          </label>
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-4">
          <pre className="min-h-[16rem] whitespace-pre-wrap break-all rounded border border-[var(--border)] bg-[var(--bg)] p-4 font-mono text-[var(--font-size-sm)] leading-relaxed">
            {busy ? "…" : preview}
          </pre>
        </div>
      </div>
    </div>
  );
}
