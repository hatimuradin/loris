import { useStore } from "../store";
import { APP_VERSION } from "../lib/version";

export function StatusBar() {
  const vault = useStore((s) => s.vault);
  const setVaultModalOpen = useStore((s) => s.setVaultModalOpen);
  const git = useStore((s) => s.git);
  const refreshGit = useStore((s) => s.refreshGit);
  const project = useStore((s) => s.project);
  const showToast = useStore((s) => s.showToast);

  if (!project) return null;

  const vaultTitle = !vault?.exists
    ? "Create vault"
    : vault.unlocked
      ? `Vault unlocked · ${vault.secretNames.length} secrets`
      : "Unlock vault";

  return (
    <footer className="flex h-8 items-center gap-2 border-t border-[var(--border)] bg-[var(--bg-elevated)] px-2 text-[var(--font-size-xs)] text-[var(--text-muted)]">
      <button
        type="button"
        onClick={() => showToast("Settings coming soon")}
        className="flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
        title="Settings"
        aria-label="Settings"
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
          <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.998 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>

      <button
        type="button"
        onClick={() => setVaultModalOpen(true)}
        className={`flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--bg-hover)] ${
          vault?.unlocked ? "text-[var(--accent-text)]" : ""
        }`}
        title={vaultTitle}
        aria-label={vaultTitle}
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
          <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
        </svg>
      </button>

      <div className="h-3 w-px bg-[var(--border)]" />

      <button
        type="button"
        onClick={() => void refreshGit()}
        className="flex max-w-[50%] items-center gap-1 truncate rounded px-1.5 py-0.5 hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
        title={
          git?.isRepo
            ? `${git.root ?? project.root}${git.dirty ? " (uncommitted changes)" : ""}`
            : "Not a git repository — click to refresh"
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
        <span className="truncate">
          {git?.isRepo
            ? `${git.branch ?? "detached"}${git.dirty ? " *" : ""}`
            : "no git"}
        </span>
      </button>

      <div className="flex-1" />
      <span className="truncate opacity-70">{project.meta.name}</span>
      <div className="h-3 w-px bg-[var(--border)]" />
      <span className="shrink-0 tabular-nums opacity-70" title="loris version">
        v{APP_VERSION}
      </span>
    </footer>
  );
}
