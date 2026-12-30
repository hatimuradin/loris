import { useEffect, useRef, useState } from "react";
import * as api from "../lib/api";
import { pickFolder } from "../lib/pickFolder";
import {
  loadRecentWorkspaces,
  rememberWorkspace,
  removeRecentWorkspace,
  type RecentWorkspace,
} from "../lib/recentWorkspaces";
import { useStore } from "../store";

export function WorkspaceSwitcher() {
  const project = useStore((s) => s.project);
  const loadProject = useStore((s) => s.loadProject);
  const setError = useStore((s) => s.setError);
  const showToast = useStore((s) => s.showToast);
  const [openMenu, setOpenMenu] = useState(false);
  const [recent, setRecent] = useState<RecentWorkspace[]>([]);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setRecent(loadRecentWorkspaces());
  }, [project?.root]);

  useEffect(() => {
    if (!openMenu) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpenMenu(false);
      }
    }
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [openMenu]);

  if (!project) return null;

  const label =
    project.format === "workspace" ? project.meta.name : project.meta.name;

  async function openPath(path: string) {
    try {
      const snapshot = await api.openProject(path);
      await loadProject(snapshot);
      setRecent(rememberWorkspace(snapshot.meta.name, snapshot.root));
      setOpenMenu(false);
    } catch (e) {
      setError(String(e));
    }
  }

  async function openFolder() {
    try {
      const selected = await pickFolder("Open workspace or collection folder");
      if (!selected) return;
      await openPath(selected);
      showToast("Opened");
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
      await loadProject(snapshot);
      setRecent(rememberWorkspace(snapshot.meta.name, snapshot.root));
      setOpenMenu(false);
      showToast(`Created workspace ${name}`);
    } catch (e) {
      setError(String(e));
    }
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpenMenu((v) => !v)}
        className="flex max-w-[11rem] items-center gap-1.5 rounded border border-[var(--border)] px-2 py-1 text-[var(--font-size-sm)] hover:bg-[var(--bg-hover)]"
        title={project.root}
      >
        <span className="truncate font-medium text-[var(--text)]">{label}</span>
        <span className="text-[var(--text-muted)]">▾</span>
      </button>
      {openMenu && (
        <div
          className="absolute top-full left-0 z-50 mt-1 min-w-[220px] rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg-elevated)] py-1 text-[var(--font-size-sm)]"
          style={{ boxShadow: "var(--shadow-md)" }}
        >
          <div className="px-3 py-1.5 text-[var(--font-size-xs)] text-[var(--text-muted)]">
            {project.format === "workspace" ? "Workspace" : "Collection"}
          </div>
          <button
            type="button"
            className="block w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)]"
            onClick={() => void openFolder()}
          >
            Open…
          </button>
          <button
            type="button"
            className="block w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)]"
            onClick={() => void createWorkspace()}
          >
            New workspace…
          </button>
          {recent.filter((r) => r.path !== project.root).length > 0 && (
            <>
              <div className="my-1 border-t border-[var(--border)]" />
              <div className="px-3 py-1 text-[var(--font-size-xs)] text-[var(--text-muted)]">
                Recent
              </div>
              {recent
                .filter((r) => r.path !== project.root)
                .map((r) => (
                  <div key={r.path} className="group flex items-center">
                    <button
                      type="button"
                      className="min-w-0 flex-1 truncate px-3 py-1.5 text-left hover:bg-[var(--bg-hover)]"
                      onClick={() => void openPath(r.path)}
                      title={r.path}
                    >
                      {r.name}
                    </button>
                    <button
                      type="button"
                      className="px-2 text-[var(--text-muted)] opacity-0 hover:text-[var(--danger)] group-hover:opacity-100"
                      title="Remove from recent"
                      onClick={() => setRecent(removeRecentWorkspace(r.path))}
                    >
                      ×
                    </button>
                  </div>
                ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
