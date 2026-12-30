import { useCallback, useMemo, useRef, useState } from "react";
import { useStore } from "../store";
import { usePersistedNumber } from "../hooks/usePersistedNumber";
import { KeyValueEditor } from "./KeyValueEditor";
import { UrlField } from "./UrlField";
import { CopyAsPopup } from "./CopyAsPopup";
import { ResizeHandle } from "./ResizeHandle";
import { ResponsePane } from "./ResponsePane";
import { AuthEditor, findInheritedAuthLabel } from "./AuthEditor";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
const REQUEST_PANE_MIN = 280;
const RESPONSE_PANE_MIN = 260;

export function RequestEditor() {
  const draft = useStore((s) => s.draft);
  const dirty = useStore((s) => s.dirty);
  const sending = useStore((s) => s.sending);
  const selectedPath = useStore((s) => s.selectedPath);
  const project = useStore((s) => s.project);
  const updateDraft = useStore((s) => s.updateDraft);
  const send = useStore((s) => s.send);
  const save = useStore((s) => s.save);
  const [tab, setTab] = useState<"params" | "headers" | "auth" | "body">(
    "headers",
  );
  const [copyOpen, setCopyOpen] = useState(false);
  const splitRef = useRef<HTMLDivElement>(null);
  const [requestPaneWidth, setRequestPaneWidth] = usePersistedNumber(
    "loris.requestPaneWidth",
    0,
  );

  const inheritedFrom = useMemo(
    () =>
      findInheritedAuthLabel(project?.collections ?? [], selectedPath),
    [project?.collections, selectedPath],
  );

  const onSplitDelta = useCallback(
    (delta: number) => {
      const total = splitRef.current?.clientWidth ?? 0;
      if (total <= 0) return;
      setRequestPaneWidth((prev) => {
        const current =
          prev > 0 ? prev : Math.floor(total / 2);
        const max = Math.max(
          REQUEST_PANE_MIN,
          total - RESPONSE_PANE_MIN,
        );
        return Math.min(max, Math.max(REQUEST_PANE_MIN, current + delta));
      });
    },
    [setRequestPaneWidth],
  );

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--bg-panel)]">
      <div className="shrink-0 border-b border-[var(--border)] px-4 py-2">
        <input
          value={draft.name}
          onChange={(e) => updateDraft({ name: e.target.value })}
          className="w-full bg-transparent font-medium outline-none"
        />
        <div className="truncate text-[var(--font-size-xs)] text-[var(--text-muted)]">
          {selectedPath ?? "unsaved"}
          {dirty ? " · unsaved changes" : ""}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 border-b border-[var(--border)] px-4 py-3">
        <select
          value={draft.method}
          onChange={(e) => updateDraft({ method: e.target.value })}
          className="field px-2 py-2 font-semibold"
        >
          {METHODS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <UrlField />
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setCopyOpen(true)}
            className="flex h-8 min-w-8 items-center justify-center rounded border border-[var(--border)] px-1.5 font-mono text-[var(--font-size-sm)] font-semibold text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
            title="Copy as…"
            aria-label="Copy as"
          >
            {"</>"}
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!selectedPath || !dirty}
            className={`flex h-8 w-8 items-center justify-center rounded border border-[var(--border)] hover:bg-[var(--bg-hover)] disabled:opacity-40 ${
              dirty ? "text-[var(--accent-text)]" : "text-[var(--text-muted)]"
            }`}
            title={dirty ? "Save (Ctrl+S)" : "Saved"}
            aria-label="Save"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <polyline points="17 21 17 13 7 13 7 21" />
              <polyline points="7 3 7 8 15 8" />
            </svg>
          </button>
          <CopyAsPopup open={copyOpen} onClose={() => setCopyOpen(false)} />
        </div>
        <button
          onClick={() => void send()}
          disabled={sending}
          className="btn-primary shrink-0 px-4 py-2 disabled:opacity-60"
          title="Send (Ctrl+Enter)"
        >
          {sending ? "Sending…" : "Send"}
        </button>
      </div>

      <div ref={splitRef} className="flex min-h-0 flex-1">
        <div
          className="flex min-h-0 min-w-0 flex-col"
          style={{
            width:
              requestPaneWidth > 0 ? requestPaneWidth : "50%",
            flex: requestPaneWidth > 0 ? "0 0 auto" : "1 1 0%",
          }}
        >
          <div className="flex shrink-0 gap-1 px-4">
            {(
              [
                ["params", "Query"],
                ["headers", "Headers"],
                ["auth", "Auth"],
                ["body", "Body"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`rounded-t px-3 py-1.5 ${
                  tab === id
                    ? "bg-[var(--bg)] text-[var(--text)] border-b-2 border-[var(--accent-strong)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-auto border-t border-[var(--border)] bg-[var(--bg)] px-4 py-3">
            {tab === "params" && (
              <KeyValueEditor
                rows={draft.query}
                onChange={(query) => updateDraft({ query })}
              />
            )}
            {tab === "headers" && (
              <KeyValueEditor
                rows={draft.headers}
                onChange={(headers) => updateDraft({ headers })}
              />
            )}
            {tab === "auth" && (
              <AuthEditor
                auth={draft.auth ?? { mode: "inherit" }}
                onChange={(auth) => updateDraft({ auth })}
                inheritedFrom={inheritedFrom}
              />
            )}
            {tab === "body" && (
              <div className="space-y-2">
                <select
                  value={draft.body.type}
                  onChange={(e) =>
                    updateDraft({
                      body: { ...draft.body, type: e.target.value },
                    })
                  }
                  className="field px-2 py-1.5"
                >
                  <option value="none">None</option>
                  <option value="json">JSON</option>
                  <option value="raw">Raw</option>
                  <option value="form">Form (key=value lines)</option>
                </select>
                {draft.body.type !== "none" && (
                  <textarea
                    value={draft.body.content}
                    onChange={(e) =>
                      updateDraft({
                        body: { ...draft.body, content: e.target.value },
                      })
                    }
                    rows={12}
                    className="field w-full resize-y px-3 py-2 font-mono"
                    placeholder={
                      draft.body.type === "json"
                        ? '{\n  "hello": "{{name}}"\n}'
                        : draft.body.type === "form"
                          ? "token={{@apiKey}}"
                          : "raw body"
                    }
                  />
                )}
              </div>
            )}
          </div>
        </div>
        <ResizeHandle orientation="vertical" onDelta={onSplitDelta} />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--bg)]">
          <ResponsePane />
        </div>
      </div>
    </section>
  );
}
