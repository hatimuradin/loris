import { useStore } from "../store";
import { ThemeToggle } from "./ThemeToggle";
import { EnvSelector } from "./EnvSelector";
import { WorkspaceSwitcher } from "./WorkspaceSwitcher";

export function EnvironmentBar() {
  const project = useStore((s) => s.project);
  const git = useStore((s) => s.git);
  const refreshGit = useStore((s) => s.refreshGit);
  const mainView = useStore((s) => s.mainView);
  const sidebarVisible = useStore((s) => s.sidebarVisible);
  const toggleSidebar = useStore((s) => s.toggleSidebar);
  if (!project) return null;

  return (
    <div className="flex h-10 items-center gap-3 border-b border-[var(--border)] bg-[var(--bg-elevated)] px-3">
      <WorkspaceSwitcher />
      {mainView === "environments" && (
        <span className="rounded px-2 py-0.5 text-[var(--font-size-xs)] text-[var(--accent-text)] bg-[var(--accent-soft)]">
          Environments
        </span>
      )}
      <div className="flex-1" />
      <EnvSelector />
      <button
        type="button"
        onClick={toggleSidebar}
        className={`flex h-7 w-7 items-center justify-center rounded border border-[var(--border)] hover:bg-[var(--bg-hover)] ${
          sidebarVisible
            ? "text-[var(--accent-text)] bg-[var(--accent-soft)]"
            : "text-[var(--text-muted)]"
        }`}
        title={sidebarVisible ? "Hide sidebar (Ctrl+B)" : "Show sidebar (Ctrl+B)"}
        aria-label={sidebarVisible ? "Hide sidebar" : "Show sidebar"}
        aria-pressed={sidebarVisible}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M9 4v16" />
          {sidebarVisible ? null : <path d="M3 4h6v16H3z" fill="currentColor" opacity="0.18" stroke="none" />}
        </svg>
      </button>
      <button
        type="button"
        onClick={() => void refreshGit()}
        className="btn-secondary flex items-center gap-1.5 px-2.5 py-1 text-[var(--font-size-sm)]"
        title={
          git?.isRepo
            ? `${git.root ?? project.root}${git.dirty ? " · uncommitted changes" : ""}`
            : "Not a git repository"
        }
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <circle cx="6" cy="6" r="2" />
          <circle cx="18" cy="6" r="2" />
          <circle cx="12" cy="18" r="2" />
          <path d="M6 8v4a4 4 0 0 0 4 4h2" />
          <path d="M18 8v2a4 4 0 0 1-4 4h-2" />
        </svg>
        {git?.isRepo ? (
          <span>
            {git.branch ?? "HEAD"}
            {git.dirty ? " *" : ""}
          </span>
        ) : (
          <span>git</span>
        )}
      </button>
      <ThemeToggle />
    </div>
  );
}
