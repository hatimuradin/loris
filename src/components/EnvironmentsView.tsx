import { useEffect, useMemo, useState } from "react";
import type { EnvironmentFile, EnvironmentSummary, EnvVarView } from "../types";
import * as api from "../lib/api";
import { useStore } from "../store";

type EditableVar = {
  key: string;
  kind: "plain" | "secret";
  value: string;
  secretRef: string;
};

function toRows(vars: Record<string, EnvVarView>): EditableVar[] {
  return Object.entries(vars)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, v]) => ({
      key,
      kind: v.kind === "secret" ? "secret" : "plain",
      value: v.value ?? "",
      secretRef: v.secretRef ?? "",
    }));
}

function toEnvironmentFile(name: string, rows: EditableVar[]): EnvironmentFile {
  const vars: EnvironmentFile["vars"] = {};
  for (const row of rows) {
    const key = row.key.trim();
    if (!key) continue;
    if (row.kind === "secret") {
      vars[key] = { $secret: row.secretRef.trim() || key };
    } else {
      vars[key] = row.value;
    }
  }
  return { name, vars };
}

export function EnvironmentsView() {
  const project = useStore((s) => s.project);
  const setMainView = useStore((s) => s.setMainView);
  const setError = useStore((s) => s.setError);
  const loadProject = useStore((s) => s.loadProject);
  const vault = useStore((s) => s.vault);
  const setVaultModalOpen = useStore((s) => s.setVaultModalOpen);

  const environments = project?.environments ?? [];
  const [selectedPath, setSelectedPath] = useState<string | null>(
    environments[0]?.path ?? null,
  );
  const selected = useMemo(
    () => environments.find((e) => e.path === selectedPath) ?? null,
    [environments, selectedPath],
  );

  const [name, setName] = useState("");
  const [rows, setRows] = useState<EditableVar[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!selected) {
      setName("");
      setRows([]);
      setDirty(false);
      return;
    }
    setName(selected.name);
    setRows(toRows(selected.vars));
    setDirty(false);
  }, [selected]);

  useEffect(() => {
    if (
      selectedPath &&
      !environments.some((e) => e.path === selectedPath) &&
      environments[0]
    ) {
      setSelectedPath(environments[0].path);
    }
  }, [environments, selectedPath]);

  if (!project) return null;

  function updateRow(index: number, patch: Partial<EditableVar>) {
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
    setDirty(true);
  }

  function removeRow(index: number) {
    setRows((prev) => prev.filter((_, i) => i !== index));
    setDirty(true);
  }

  function addRow() {
    setRows((prev) => [
      ...prev,
      { key: "", kind: "plain", value: "", secretRef: "" },
    ]);
    setDirty(true);
  }

  async function save() {
    if (!selected || !project) return;
    const root = project.root;
    setSaving(true);
    setError(null);
    try {
      const environment = toEnvironmentFile(name.trim() || selected.name, rows);
      const path = selected.path;
      await api.saveEnvironment(root, path, environment);
      const refreshed = await api.openProject(root);
      await loadProject(refreshed);
      setSelectedPath(path);
      setDirty(false);
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  }

  function selectEnv(env: EnvironmentSummary) {
    if (dirty && !confirm("Discard unsaved environment changes?")) return;
    setSelectedPath(env.path);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
        <div>
          <h2 className="text-lg font-medium">Environments</h2>
          <p className="text-sm text-[var(--text-muted)]">
            Edit variables stored in YAML. Secrets use vault refs — values stay
            local.
          </p>
        </div>
        <button
          onClick={() => setMainView("request")}
          className="btn-secondary px-3 py-1.5"
        >
          Back to requests
        </button>
      </div>

      <div className="flex min-h-0 flex-1">
        <aside className="w-56 shrink-0 overflow-auto border-r border-[var(--border)] bg-[var(--bg-elevated)] p-2">
          <div className="mb-2 px-2 text-[var(--font-size-xs)] tracking-wider text-[var(--text-muted)] uppercase">
            Environments
          </div>
          {environments.length === 0 ? (
            <p className="px-2 text-[var(--text-muted)]">No environments</p>
          ) : (
            <ul className="space-y-0.5">
              {environments.map((env) => (
                <li key={env.path}>
                  <button
                    onClick={() => selectEnv(env)}
                    className={`w-full rounded px-2 py-1.5 text-left hover:bg-[var(--bg-hover)] ${
                      selectedPath === env.path ? "bg-[var(--active-row)]" : ""
                    }`}
                  >
                    <div className="font-medium">{env.name}</div>
                    <div className="truncate text-xs text-[var(--text-muted)]">
                      {env.path}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          {!selected ? (
            <div className="flex flex-1 items-center justify-center text-sm text-[var(--text-muted)]">
              Select an environment
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3 border-b border-[var(--border)] px-4 py-3">
                <label className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
                  Name
                  <input
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setDirty(true);
                    }}
                    className="field px-2 py-1.5"
                  />
                </label>
                <div className="flex-1" />
                {dirty && (
                  <span className="text-[var(--font-size-xs)] text-[var(--warning)]">
                    Unsaved changes
                  </span>
                )}
                <button
                  disabled={saving || !dirty}
                  onClick={() => void save()}
                  className="btn-primary px-4 py-1.5 disabled:opacity-40"
                >
                  {saving ? "Saving…" : "Save"}
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-auto p-4">
                <div className="mb-3 grid grid-cols-[1fr_110px_1.4fr_32px] gap-2 px-1 text-xs text-[var(--text-muted)]">
                  <span>Variable</span>
                  <span>Type</span>
                  <span>Value / secret ref</span>
                  <span />
                </div>
                <div className="space-y-2">
                  {rows.map((row, index) => (
                    <div
                      key={index}
                      className="grid grid-cols-[1fr_110px_1.4fr_32px] items-center gap-2"
                    >
                      <input
                        value={row.key}
                        onChange={(e) => updateRow(index, { key: e.target.value })}
                        placeholder="baseUrl"
                        className="field px-2 py-1.5 font-mono"
                      />
                      <select
                        value={row.kind}
                        onChange={(e) =>
                          updateRow(index, {
                            kind: e.target.value as "plain" | "secret",
                          })
                        }
                        className="field px-2 py-1.5"
                      >
                        <option value="plain">Plain</option>
                        <option value="secret">Secret</option>
                      </select>
                      {row.kind === "plain" ? (
                        <input
                          value={row.value}
                          onChange={(e) =>
                            updateRow(index, { value: e.target.value })
                          }
                          placeholder="value"
                          className="field px-2 py-1.5 font-mono"
                        />
                      ) : (
                        <div className="flex gap-2">
                          <input
                            value={row.secretRef}
                            onChange={(e) =>
                              updateRow(index, { secretRef: e.target.value })
                            }
                            placeholder="vault secret name"
                            list="vault-secret-names"
                            className="field min-w-0 flex-1 px-2 py-1.5 font-mono"
                          />
                          {(!vault?.unlocked || !vault.exists) && (
                            <button
                              type="button"
                              onClick={() => setVaultModalOpen(true)}
                              className="shrink-0 text-[var(--font-size-xs)] text-[var(--accent-text)] hover:underline"
                            >
                              Vault
                            </button>
                          )}
                        </div>
                      )}
                      <button
                        onClick={() => removeRow(index)}
                        className="text-[var(--text-muted)] hover:text-[var(--danger)]"
                        title="Remove"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  onClick={addRow}
                  className="mt-3 text-[var(--accent-text)] hover:underline"
                >
                  + Add variable
                </button>
                {vault?.unlocked && vault.secretNames.length > 0 && (
                  <datalist id="vault-secret-names">
                    {vault.secretNames.map((n) => (
                      <option key={n} value={n} />
                    ))}
                  </datalist>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
