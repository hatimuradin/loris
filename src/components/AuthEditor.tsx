import type { RequestAuth } from "../types";
import { useStore } from "../store";

const MODES: { id: RequestAuth["mode"]; label: string }[] = [
  { id: "inherit", label: "Inherit" },
  { id: "none", label: "No Auth" },
  { id: "bearer", label: "Bearer Token" },
  { id: "basic", label: "Basic Auth" },
  { id: "apikey", label: "API Key" },
];

type Props = {
  auth: RequestAuth;
  onChange: (auth: RequestAuth) => void;
  /** When inherit, show where it comes from */
  inheritedFrom?: string | null;
  readOnly?: boolean;
};

export function AuthEditor({ auth, onChange, inheritedFrom, readOnly }: Props) {
  const vault = useStore((s) => s.vault);
  const setVaultModalOpen = useStore((s) => s.setVaultModalOpen);
  const mode = auth.mode || "inherit";

  function patch(p: Partial<RequestAuth>) {
    onChange({ ...auth, ...p });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {MODES.map((m) => {
          const selected = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              disabled={readOnly}
              onClick={() => patch({ mode: m.id })}
              className={`rounded px-3 py-1.5 text-[var(--font-size-sm)] disabled:opacity-60 ${
                selected
                  ? "bg-[var(--accent-soft)] text-[var(--accent-text)] ring-1 ring-[var(--accent-strong)]"
                  : "border border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {mode === "inherit" && (
        <p className="text-[var(--font-size-sm)] text-[var(--text-muted)]">
          {inheritedFrom
            ? `Uses auth from ${inheritedFrom}.`
            : "Uses auth from the nearest parent folder (or none)."}{" "}
          Secrets work via <code className="text-[var(--accent-text)]">{"{{@name}}"}</code>{" "}
          or env vars.
        </p>
      )}

      {mode === "none" && (
        <p className="text-[var(--font-size-sm)] text-[var(--text-muted)]">
          No authentication headers will be added for this request.
        </p>
      )}

      {mode === "bearer" && (
        <label className="block space-y-1 text-[var(--font-size-sm)] text-[var(--text-muted)]">
          Token
          <input
            value={auth.token ?? ""}
            disabled={readOnly}
            onChange={(e) => patch({ token: e.target.value })}
            placeholder="{{@apiKey}} or {{token}}"
            list="vault-secret-names-auth"
            className="field w-full px-3 py-2 font-mono text-[var(--text)]"
          />
          <span className="text-[var(--font-size-xs)]">
            Sent as <code>Authorization: Bearer …</code>
          </span>
        </label>
      )}

      {mode === "basic" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-[var(--font-size-sm)] text-[var(--text-muted)]">
            Username
            <input
              value={auth.username ?? ""}
              disabled={readOnly}
              onChange={(e) => patch({ username: e.target.value })}
              className="field w-full px-3 py-2 font-mono text-[var(--text)]"
            />
          </label>
          <label className="block space-y-1 text-[var(--font-size-sm)] text-[var(--text-muted)]">
            Password
            <input
              value={auth.password ?? ""}
              disabled={readOnly}
              onChange={(e) => patch({ password: e.target.value })}
              placeholder="{{@password}}"
              list="vault-secret-names-auth"
              className="field w-full px-3 py-2 font-mono text-[var(--text)]"
            />
          </label>
        </div>
      )}

      {mode === "apikey" && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-[var(--font-size-sm)] text-[var(--text-muted)]">
              Key
              <input
                value={auth.key ?? "X-API-Key"}
                disabled={readOnly}
                onChange={(e) => patch({ key: e.target.value })}
                className="field w-full px-3 py-2 font-mono text-[var(--text)]"
              />
            </label>
            <label className="block space-y-1 text-[var(--font-size-sm)] text-[var(--text-muted)]">
              Value
              <input
                value={auth.value ?? ""}
                disabled={readOnly}
                onChange={(e) => patch({ value: e.target.value })}
                placeholder="{{@apiKey}}"
                list="vault-secret-names-auth"
                className="field w-full px-3 py-2 font-mono text-[var(--text)]"
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-[var(--font-size-sm)] text-[var(--text-muted)]">
            Placement
            <select
              value={auth.placement ?? "header"}
              disabled={readOnly}
              onChange={(e) => patch({ placement: e.target.value })}
              className="field px-2 py-1.5 text-[var(--text)]"
            >
              <option value="header">Header</option>
              <option value="query">Query</option>
            </select>
          </label>
        </div>
      )}

      {(mode === "bearer" || mode === "basic" || mode === "apikey") && (
        <div className="flex items-center gap-2 text-[var(--font-size-xs)] text-[var(--text-muted)]">
          <span>
            Tip: use <code className="text-[var(--accent-text)]">{"{{@secret}}"}</code> for vault
            values.
          </span>
          {!vault?.unlocked && (
            <button
              type="button"
              className="text-[var(--accent-text)] hover:underline"
              onClick={() => setVaultModalOpen(true)}
            >
              Unlock vault
            </button>
          )}
        </div>
      )}

      {vault?.unlocked && vault.secretNames.length > 0 && (
        <datalist id="vault-secret-names-auth">
          {vault.secretNames.map((n) => (
            <option key={n} value={`{{@${n}}}`} />
          ))}
        </datalist>
      )}
    </div>
  );
}

/** Walk parents to describe inherit source for UI. */
export function findInheritedAuthLabel(
  nodes: import("../types").CollectionNode[],
  requestPath: string | null,
): string | null {
  if (!requestPath) return null;
  const parts = requestPath.replace(/\\/g, "/").split("/");
  for (let i = parts.length - 1; i >= 1; i--) {
    const parentPath = parts.slice(0, i).join("/");
    const folder = findNode(nodes, parentPath);
    if (folder?.kind === "folder" && folder.auth && folder.auth.mode !== "inherit") {
      return `folder “${folder.name}” (${folder.auth.mode})`;
    }
  }
  return null;
}

function findNode(
  nodes: import("../types").CollectionNode[],
  path: string,
): import("../types").CollectionNode | null {
  for (const n of nodes) {
    if (n.path === path) return n;
    const child = findNode(n.children ?? [], path);
    if (child) return child;
  }
  return null;
}
