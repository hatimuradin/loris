import { useMemo, useState } from "react";
import * as api from "../lib/api";
import { pickFolder } from "../lib/pickFolder";
import {
  loadRecentWorkspaces,
  rememberWorkspace,
  removeRecentWorkspace,
  type RecentWorkspace,
} from "../lib/recentWorkspaces";
import { useStore } from "../store";
import { ThemeToggle } from "./ThemeToggle";
import mascot from "../assets/loris-mascot.png";

export function Welcome() {
  const loadProject = useStore((s) => s.loadProject);
  const setError = useStore((s) => s.setError);
  const error = useStore((s) => s.error);
  const [recent, setRecent] = useState<RecentWorkspace[]>(() =>
    loadRecentWorkspaces(),
  );

  const hasRecent = useMemo(() => recent.length > 0, [recent]);

  async function openPath(path: string) {
    try {
      const snapshot = await api.openProject(path);
      rememberWorkspace(snapshot.meta.name, snapshot.root);
      setRecent(loadRecentWorkspaces());
      await loadProject(snapshot);
    } catch (e) {
      setRecent(removeRecentWorkspace(path));
      setError(String(e));
    }
  }

  async function openFolder() {
    try {
      const selected = await pickFolder(
        "Open workspace (workspace.yml) or collection folder",
      );
      if (!selected) return;
      await openPath(selected);
    } catch (e) {
      setError(String(e));
    }
  }

  async function createWorkspace() {
    try {
      const selected = await pickFolder("Choose folder for new workspace");
      if (!selected) return;
      const name = selected.split(/[/\\]/).filter(Boolean).pop() || "workspace";
      const snapshot = await api.initWorkspace(selected, name);
      rememberWorkspace(snapshot.meta.name, snapshot.root);
      setRecent(loadRecentWorkspaces());
      await loadProject(snapshot);
    } catch (e) {
      setError(String(e));
    }
  }

  async function createCollection() {
    try {
      const selected = await pickFolder(
        "Choose folder for new Bruno-compatible collection",
      );
      if (!selected) return;
      const name = selected.split(/[/\\]/).filter(Boolean).pop() || "api";
      const snapshot = await api.initProject(selected, name);
      rememberWorkspace(snapshot.meta.name, snapshot.root);
      setRecent(loadRecentWorkspaces());
      await loadProject(snapshot);
    } catch (e) {
      setError(String(e));
    }
  }

  return (
    <div className="relative flex h-full items-center justify-center px-6">
      <div className="absolute top-3 right-3 z-10">
        <ThemeToggle />
      </div>
      <div className="flex w-full max-w-2xl flex-col items-center gap-8 md:flex-row md:items-center">
        <img
          src={mascot}
          alt="loris mascot — a big-eyed slow loris face"
          className="h-40 w-40 shrink-0 select-none drop-shadow-md md:h-52 md:w-52 [image-rendering:pixelated]"
          draggable={false}
        />
        <div className="w-full max-w-lg text-center md:text-left">
          <p className="mb-2 text-[var(--font-size-sm)] tracking-[0.18em] text-[var(--text-muted)] uppercase">
            API client
          </p>
          <h1 className="mb-3 text-4xl font-semibold tracking-tight text-[var(--text)]">
            Loris
          </h1>
          <p className="mb-8 text-[var(--text-muted)] leading-relaxed">
            {hasRecent
              ? "Pick a recent workspace or open another folder."
              : (
                <>
                  Open a{" "}
                  <code className="text-[var(--accent-text)]">workspace.yml</code>{" "}
                  (multiple collections + shared envs) or a Bruno{" "}
                  <code className="text-[var(--accent-text)]">
                    opencollection.yml
                  </code>{" "}
                  folder. Secrets stay in a local vault — never in the repo.
                </>
              )}
          </p>
          {hasRecent && (
            <div className="mb-6 text-left">
              <div className="mb-2 text-[var(--font-size-xs)] tracking-wide text-[var(--text-muted)] uppercase">
                Recent
              </div>
              <ul className="overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg-elevated)]">
                {recent.map((w) => (
                  <li
                    key={w.path}
                    className="flex items-center border-b border-[var(--border)] last:border-b-0"
                  >
                    <button
                      type="button"
                      className="min-w-0 flex-1 px-3 py-2 text-left hover:bg-[var(--bg-hover)]"
                      onClick={() => void openPath(w.path)}
                      title={w.path}
                    >
                      <div className="truncate font-medium text-[var(--text)]">
                        {w.name}
                      </div>
                      <div className="truncate text-[var(--font-size-xs)] text-[var(--text-muted)]">
                        {w.path}
                      </div>
                    </button>
                    <button
                      type="button"
                      className="px-3 py-2 text-[var(--text-muted)] hover:text-[var(--danger)]"
                      title="Remove from recent"
                      onClick={() => setRecent(removeRecentWorkspace(w.path))}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap justify-center gap-3 md:justify-start">
            <button onClick={() => void openFolder()} className="btn-primary px-4 py-2">
              Open
            </button>
            <button
              onClick={() => void createWorkspace()}
              className="btn-secondary px-4 py-2"
            >
              New workspace
            </button>
            <button
              onClick={() => void createCollection()}
              className="btn-secondary px-4 py-2"
            >
              New collection
            </button>
          </div>
          {error && (
            <p className="mt-6 rounded border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3 py-2 text-left text-[var(--danger)]">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
