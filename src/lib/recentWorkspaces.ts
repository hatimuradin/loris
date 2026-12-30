export type RecentWorkspace = {
  name: string;
  path: string;
  lastOpened: number;
};

const KEY = "loris.recentWorkspaces";
const MAX = 8;

export function loadRecentWorkspaces(): RecentWorkspace[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecentWorkspace[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((w) => w && typeof w.path === "string" && typeof w.name === "string")
      .sort((a, b) => b.lastOpened - a.lastOpened)
      .slice(0, MAX);
  } catch {
    return [];
  }
}

export function rememberWorkspace(name: string, path: string) {
  const next: RecentWorkspace[] = [
    { name, path, lastOpened: Date.now() },
    ...loadRecentWorkspaces().filter((w) => w.path !== path),
  ].slice(0, MAX);
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

export function removeRecentWorkspace(path: string) {
  const next = loadRecentWorkspaces().filter((w) => w.path !== path);
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

/** Most recently opened workspace path, if any. */
export function getLastWorkspacePath(): string | null {
  return loadRecentWorkspaces()[0]?.path ?? null;
}
