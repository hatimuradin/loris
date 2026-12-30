import { create } from "zustand";
import type {
  CollectionNode,
  EnvironmentFile,
  GitInfo,
  HttpResponseView,
  ProjectSnapshot,
  RequestFile,
  VaultStatus,
} from "./types";
import * as api from "./lib/api";
import { rememberWorkspace } from "./lib/recentWorkspaces";
import { applyTheme, getStoredTheme, type ThemeMode } from "./theme";

function emptyRequest(): RequestFile {
  return {
    name: "Untitled",
    method: "GET",
    url: "{{base_url}}/",
    headers: [{ key: "Accept", value: "application/json", enabled: true }],
    query: [],
    body: { type: "none", content: "" },
    auth: { mode: "inherit" },
  };
}

function newTabId() {
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export type RequestTab = {
  id: string;
  path: string | null;
  draft: RequestFile;
  dirty: boolean;
  response: HttpResponseView | null;
  error: string | null;
};

export type MainView = "request" | "environments";

type AppStore = {
  project: ProjectSnapshot | null;
  tabs: RequestTab[];
  activeTabId: string | null;
  selectedPath: string | null;
  draft: RequestFile;
  dirty: boolean;
  activeEnvPath: string | null;
  mainView: MainView;
  sidebarVisible: boolean;
  response: HttpResponseView | null;
  sending: boolean;
  error: string | null;
  vault: VaultStatus | null;
  vaultModalOpen: boolean;
  themeMode: ThemeMode;
  git: GitInfo | null;
  toast: string | null;
  setError: (error: string | null) => void;
  setVaultModalOpen: (open: boolean) => void;
  setMainView: (view: MainView) => void;
  setSidebarVisible: (visible: boolean) => void;
  toggleSidebar: () => void;
  setTheme: (mode: ThemeMode) => void;
  showToast: (message: string) => void;
  clearToast: () => void;
  loadProject: (snapshot: ProjectSnapshot) => Promise<void>;
  selectRequest: (node: CollectionNode) => void;
  openRequestInNewTab: (node: CollectionNode) => void;
  activateTab: (tabId: string) => void;
  closeTab: (tabId: string) => void;
  updateDraft: (patch: Partial<RequestFile>) => void;
  setActiveEnv: (path: string | null) => void;
  refreshVault: () => Promise<void>;
  refreshGit: () => Promise<void>;
  updateEnvVar: (name: string, value: string) => Promise<void>;
  send: () => Promise<void>;
  save: () => Promise<void>;
};

function normalizeRequest(req: RequestFile): RequestFile {
  return {
    ...req,
    headers: req.headers ?? [],
    query: req.query ?? [],
    body: req.body ?? { type: "none", content: "" },
    auth: req.auth ?? { mode: "inherit" },
  };
}

function normalizeNode(node: CollectionNode): CollectionNode {
  return {
    ...node,
    children: (node.children ?? []).map(normalizeNode),
    request: node.request ? normalizeRequest(node.request) : node.request,
    auth: node.auth ?? null,
  };
}

function normalizeSnapshot(snapshot: ProjectSnapshot): ProjectSnapshot {
  return {
    ...snapshot,
    environments: snapshot.environments ?? [],
    collections: (snapshot.collections ?? []).map(normalizeNode),
  };
}

function tabFromNode(node: CollectionNode): RequestTab {
  return {
    id: newTabId(),
    path: node.path,
    draft: normalizeRequest(structuredClone(node.request!)),
    dirty: false,
    response: null,
    error: null,
  };
}

function applyTab(tab: RequestTab) {
  return {
    activeTabId: tab.id,
    selectedPath: tab.path,
    draft: tab.draft,
    dirty: tab.dirty,
    response: tab.response,
    error: tab.error,
    mainView: "request" as const,
  };
}

function snapshotActiveTab(s: AppStore): RequestTab[] {
  if (!s.activeTabId) return s.tabs;
  return s.tabs.map((t) =>
    t.id === s.activeTabId
      ? {
          ...t,
          path: s.selectedPath,
          draft: s.draft,
          dirty: s.dirty,
          response: s.response,
          error: s.error,
        }
      : t,
  );
}

function getStoredSidebarVisible(): boolean {
  try {
    const raw = localStorage.getItem("loris.sidebarVisible");
    if (raw == null) return true;
    return raw !== "0" && raw !== "false";
  } catch {
    return true;
  }
}

export const useStore = create<AppStore>((set, get) => ({
  project: null,
  tabs: [],
  activeTabId: null,
  selectedPath: null,
  draft: emptyRequest(),
  dirty: false,
  activeEnvPath: null,
  mainView: "request",
  sidebarVisible: getStoredSidebarVisible(),
  response: null,
  sending: false,
  error: null,
  vault: null,
  vaultModalOpen: false,
  themeMode: getStoredTheme(),
  git: null,
  toast: null,

  setError: (error) => set({ error }),
  setVaultModalOpen: (vaultModalOpen) => set({ vaultModalOpen }),
  setMainView: (mainView) => set({ mainView }),
  setSidebarVisible: (sidebarVisible) => {
    try {
      localStorage.setItem("loris.sidebarVisible", sidebarVisible ? "1" : "0");
    } catch {
      /* ignore */
    }
    set({ sidebarVisible });
  },
  toggleSidebar: () => {
    const next = !get().sidebarVisible;
    try {
      localStorage.setItem("loris.sidebarVisible", next ? "1" : "0");
    } catch {
      /* ignore */
    }
    set({ sidebarVisible: next });
  },
  setTheme: (mode) => {
    applyTheme(mode);
    set({ themeMode: mode });
  },
  showToast: (toast) => set({ toast }),
  clearToast: () => set({ toast: null }),

  loadProject: async (snapshot) => {
    const normalized = normalizeSnapshot(snapshot);
    const prev = get();
    const sameProject = prev.project?.root === normalized.root;
    const keepEnv =
      prev.activeEnvPath &&
      normalized.environments.some((e) => e.path === prev.activeEnvPath)
        ? prev.activeEnvPath
        : (normalized.environments[0]?.path ?? null);

    rememberWorkspace(normalized.meta.name, normalized.root);

    if (sameProject) {
      set({
        project: normalized,
        activeEnvPath: keepEnv,
        error: null,
      });
    } else {
      set({
        project: normalized,
        tabs: [],
        activeTabId: null,
        selectedPath: null,
        draft: emptyRequest(),
        dirty: false,
        activeEnvPath: keepEnv,
        mainView: "request",
        response: null,
        error: null,
      });
    }

    try {
      const vault = await api.vaultStatus(normalized.root);
      set({ vault });
    } catch (e) {
      set({
        vault: { exists: false, unlocked: false, secretNames: [] },
        error: String(e),
      });
    }
    try {
      const git = await api.gitInfo(normalized.root);
      set({ git });
    } catch {
      set({ git: { isRepo: false, branch: null, dirty: false, root: null } });
    }
  },

  selectRequest: (node) => {
    if (!node.request) return;
    const s = get();
    const tabs = snapshotActiveTab(s);
    const existing = tabs.find((t) => t.path === node.path);

    if (existing) {
      // Already open — just focus that tab (keep unsaved edits).
      set({ tabs, ...applyTab(existing) });
      return;
    }

    const draft = normalizeRequest(structuredClone(node.request));

    if (s.activeTabId) {
      const nextTabs = tabs.map((t) =>
        t.id === s.activeTabId
          ? {
              ...t,
              path: node.path,
              draft,
              dirty: false,
              response: null,
              error: null,
            }
          : t,
      );
      const active = nextTabs.find((t) => t.id === s.activeTabId)!;
      set({ tabs: nextTabs, ...applyTab(active) });
      return;
    }

    const tab = tabFromNode(node);
    set({ tabs: [tab], ...applyTab(tab) });
  },

  openRequestInNewTab: (node) => {
    if (!node.request) return;
    const s = get();
    const tabs = snapshotActiveTab(s);
    const existing = tabs.find((t) => t.path === node.path);
    if (existing) {
      // Already open — focus that tab instead of duplicating.
      set({ tabs, ...applyTab(existing) });
      return;
    }
    const tab = tabFromNode(node);
    set({ tabs: [...tabs, tab], ...applyTab(tab) });
  },

  activateTab: (tabId) => {
    const s = get();
    if (tabId === s.activeTabId) {
      set({ mainView: "request" });
      return;
    }
    const tabs = snapshotActiveTab(s);
    const tab = tabs.find((t) => t.id === tabId);
    if (!tab) return;
    set({ tabs, ...applyTab(tab) });
  },

  closeTab: (tabId) => {
    const s = get();
    const tabs = snapshotActiveTab(s);
    const idx = tabs.findIndex((t) => t.id === tabId);
    if (idx < 0) return;
    const next = tabs.filter((t) => t.id !== tabId);
    if (next.length === 0) {
      set({
        tabs: [],
        activeTabId: null,
        selectedPath: null,
        draft: emptyRequest(),
        dirty: false,
        response: null,
        error: null,
      });
      return;
    }
    if (tabId !== s.activeTabId) {
      set({ tabs: next });
      return;
    }
    const fallback = next[Math.min(idx, next.length - 1)]!;
    set({ tabs: next, ...applyTab(fallback) });
  },

  updateDraft: (patch) =>
    set((s) => {
      const draft = { ...s.draft, ...patch };
      const tabs = s.activeTabId
        ? s.tabs.map((t) =>
            t.id === s.activeTabId ? { ...t, draft, dirty: true } : t,
          )
        : s.tabs;
      return { draft, dirty: true, tabs };
    }),

  setActiveEnv: (path) => set({ activeEnvPath: path }),

  refreshVault: async () => {
    const project = get().project;
    if (!project) return;
    const vault = await api.vaultStatus(project.root);
    set({ vault });
  },

  refreshGit: async () => {
    const project = get().project;
    if (!project) return;
    try {
      const git = await api.gitInfo(project.root);
      set({ git });
    } catch {
      set({ git: { isRepo: false, branch: null, dirty: false, root: null } });
    }
  },

  updateEnvVar: async (name, value) => {
    const { project, activeEnvPath } = get();
    if (!project || !activeEnvPath) {
      set({ error: "Select an environment first" });
      return;
    }
    const env = project.environments.find((e) => e.path === activeEnvPath);
    if (!env) return;

    const vars: EnvironmentFile["vars"] = {};
    for (const [k, v] of Object.entries(env.vars)) {
      if (k === name) {
        if (v.kind === "secret") {
          vars[k] = { $secret: v.secretRef ?? k };
        } else {
          vars[k] = value;
        }
      } else if (v.kind === "secret") {
        vars[k] = { $secret: v.secretRef ?? k };
      } else {
        vars[k] = v.value ?? "";
      }
    }
    if (!(name in vars)) {
      vars[name] = value;
    }

    try {
      await api.saveEnvironment(project.root, activeEnvPath, {
        name: env.name,
        vars,
      });
      const refreshed = await api.openProject(project.root);
      set({ project: refreshed, error: null });
    } catch (e) {
      set({ error: String(e) });
    }
  },

  send: async () => {
    const { project, draft, activeEnvPath, activeTabId, selectedPath } = get();
    if (!project) return;
    set({ sending: true, error: null });
    try {
      const response = await api.sendRequest({
        projectRoot: project.root,
        method: draft.method,
        url: draft.url,
        headers: draft.headers,
        query: draft.query,
        body: draft.body,
        auth: draft.auth ?? { mode: "inherit" },
        requestPath: selectedPath,
        environmentPath: activeEnvPath,
      });
      set((s) => ({
        response,
        sending: false,
        error: null,
        tabs: activeTabId
          ? s.tabs.map((t) =>
              t.id === activeTabId ? { ...t, response, error: null } : t,
            )
          : s.tabs,
      }));
    } catch (e) {
      const message = String(e);
      set((s) => ({
        sending: false,
        error: message,
        tabs: activeTabId
          ? s.tabs.map((t) =>
              t.id === activeTabId ? { ...t, error: message } : t,
            )
          : s.tabs,
      }));
    }
  },

  save: async () => {
    const { project, selectedPath, draft, activeTabId } = get();
    if (!project || !selectedPath) {
      set({ error: "Select a request to save" });
      return;
    }
    try {
      await api.saveRequest(project.root, selectedPath, draft);
      const refreshed = await api.openProject(project.root);
      set((s) => ({
        project: refreshed,
        dirty: false,
        error: null,
        tabs: activeTabId
          ? s.tabs.map((t) =>
              t.id === activeTabId ? { ...t, dirty: false, error: null } : t,
            )
          : s.tabs,
      }));
    } catch (e) {
      set({ error: String(e) });
    }
  },
}));
