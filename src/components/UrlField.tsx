import { useMemo, useRef, useState } from "react";
import { useStore } from "../store";

type Segment =
  | { kind: "text"; value: string }
  | { kind: "var"; value: string; name: string; secret: boolean };

function parseUrl(url: string): Segment[] {
  const re = /\{\{\s*(@?)([a-zA-Z0-9_.-]+)\s*\}\}/g;
  const parts: Segment[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(url)) !== null) {
    if (match.index > last) {
      parts.push({ kind: "text", value: url.slice(last, match.index) });
    }
    parts.push({
      kind: "var",
      value: match[0],
      name: match[2],
      secret: match[1] === "@",
    });
    last = match.index + match[0].length;
  }
  if (last < url.length) {
    parts.push({ kind: "text", value: url.slice(last) });
  }
  if (parts.length === 0) {
    parts.push({ kind: "text", value: url });
  }
  return parts;
}

export function UrlField() {
  const draft = useStore((s) => s.draft);
  const updateDraft = useStore((s) => s.updateDraft);
  const project = useStore((s) => s.project);
  const activeEnvPath = useStore((s) => s.activeEnvPath);
  const updateEnvVar = useStore((s) => s.updateEnvVar);
  const showToast = useStore((s) => s.showToast);
  const setMainView = useStore((s) => s.setMainView);

  const [editing, setEditing] = useState(false);
  const [hoverVar, setHoverVar] = useState<string | null>(null);
  const [hoverSecret, setHoverSecret] = useState(false);
  const [draftValue, setDraftValue] = useState("");
  const originalValue = useRef("");
  const leaveTimer = useRef<number | null>(null);
  const vault = useStore((s) => s.vault);
  const setVaultModalOpen = useStore((s) => s.setVaultModalOpen);

  const env = useMemo(
    () => project?.environments.find((e) => e.path === activeEnvPath) ?? null,
    [project, activeEnvPath],
  );

  const segments = useMemo(() => parseUrl(draft.url), [draft.url]);

  function clearLeave() {
    if (leaveTimer.current != null) {
      window.clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
  }

  function scheduleLeave() {
    clearLeave();
    leaveTimer.current = window.setTimeout(() => {
      setHoverVar(null);
      setHoverSecret(false);
    }, 200);
  }

  function openVar(name: string, secret: boolean) {
    clearLeave();
    setHoverSecret(secret);
    if (secret) {
      setHoverVar(name);
      setDraftValue("");
      originalValue.current = "";
      return;
    }
    const view = env?.vars[name];
    const current = view?.kind === "secret" ? "" : (view?.value ?? "");
    originalValue.current = current;
    setDraftValue(current);
    setHoverVar(name);
  }

  async function commitIfChanged() {
    if (!hoverVar || hoverSecret) return;
    const view = env?.vars[hoverVar];
    if (view?.kind === "secret") {
      setHoverVar(null);
      return;
    }
    if (draftValue === originalValue.current) {
      setHoverVar(null);
      return;
    }
    const name = hoverVar;
    try {
      await updateEnvVar(name, draftValue);
      showToast(`Updated {{${name}}}`);
    } catch {
      // store sets error
    } finally {
      setHoverVar(null);
      setHoverSecret(false);
    }
  }

  if (editing) {
    return (
      <input
        autoFocus
        value={draft.url}
        onChange={(e) => updateDraft({ url: e.target.value })}
        onBlur={() => setEditing(false)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "Escape") setEditing(false);
        }}
        placeholder="https://api.example.com/{{path}}"
        className="field min-w-0 flex-1 px-3 py-2 font-mono"
      />
    );
  }

  const activeView = hoverVar ? env?.vars[hoverVar] : null;

  return (
    <div className="relative min-w-0 flex-1">
      <div
        className="field flex min-h-[2.5rem] cursor-text flex-wrap items-center gap-0.5 px-3 py-2 font-mono"
        onClick={() => setEditing(true)}
        title="Click to edit URL"
      >
        {draft.url.trim() === "" && (
          <span className="text-[var(--text-muted)]">
            https://api.example.com/{"{{path}}"}
          </span>
        )}
        {segments.map((seg, i) =>
          seg.kind === "text" ? (
            <span key={i} className="whitespace-pre-wrap break-all">
              {seg.value}
            </span>
          ) : (
            <button
              key={i}
              type="button"
              className="rounded px-1 text-[var(--accent-text)] bg-[var(--accent-soft)] hover:brightness-95"
              onMouseEnter={() => openVar(seg.name, seg.secret)}
              onMouseLeave={scheduleLeave}
              onClick={(e) => {
                e.stopPropagation();
                openVar(seg.name, seg.secret);
              }}
            >
              {seg.value}
            </button>
          ),
        )}
      </div>

      {hoverVar && (
        <div
          className="absolute top-full left-0 z-20 mt-1 w-80 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg-elevated)] p-3"
          style={{ boxShadow: "var(--shadow-md)" }}
          onMouseEnter={clearLeave}
          onMouseLeave={scheduleLeave}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <code className="text-[var(--accent-text)]">
              {hoverSecret ? `{{@${hoverVar}}}` : `{{${hoverVar}}}`}
            </code>
            {hoverSecret ? (
              <button
                className="text-[var(--font-size-xs)] text-[var(--accent-text)] hover:underline"
                onClick={() => setVaultModalOpen(true)}
              >
                Open vault
              </button>
            ) : (
              !env && (
                <button
                  className="text-[var(--font-size-xs)] text-[var(--accent-text)] hover:underline"
                  onClick={() => setMainView("environments")}
                >
                  Configure env
                </button>
              )
            )}
          </div>
          {hoverSecret ? (
            <p className="text-[var(--font-size-sm)] text-[var(--text-muted)]">
              Vault secret
              {vault?.unlocked
                ? vault.secretNames.includes(hoverVar)
                  ? " — present in unlocked vault"
                  : " — not found in vault yet"
                : " — unlock the vault to resolve"}
              . Value stays in OS app data, not git.
            </p>
          ) : !env ? (
            <p className="text-[var(--font-size-sm)] text-[var(--text-muted)]">
              No environment selected.
            </p>
          ) : activeView?.kind === "secret" ? (
            <p className="text-[var(--font-size-sm)] text-[var(--text-muted)]">
              Secret ref: <code>{activeView.secretRef ?? hoverVar}</code>
            </p>
          ) : (
            <input
              autoFocus
              value={draftValue}
              onChange={(e) => setDraftValue(e.target.value)}
              onBlur={() => void commitIfChanged()}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.currentTarget.blur();
                }
                if (e.key === "Escape") {
                  setDraftValue(originalValue.current);
                  setHoverVar(null);
                  setHoverSecret(false);
                }
              }}
              className="field w-full px-2 py-1.5 font-mono"
              placeholder={activeView ? "Value" : "Not defined — will create"}
            />
          )}
        </div>
      )}
    </div>
  );
}
