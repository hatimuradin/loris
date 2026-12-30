import { useCallback, useEffect, useRef, useState } from "react";
import { EnvironmentBar } from "./components/EnvironmentBar";
import { EnvironmentsView } from "./components/EnvironmentsView";
import { RequestEditor } from "./components/RequestEditor";
import { RequestTabs } from "./components/RequestTabs";
import { ResizeHandle } from "./components/ResizeHandle";
import { Sidebar } from "./components/Sidebar";
import { StatusBar } from "./components/StatusBar";
import { TitleBar } from "./components/TitleBar";
import { ToastBanner } from "./components/ToastBanner";
import { VaultModal } from "./components/VaultModal";
import { Welcome } from "./components/Welcome";
import { useAppShortcuts } from "./hooks/useAppShortcuts";
import { usePersistedNumber } from "./hooks/usePersistedNumber";
import * as api from "./lib/api";
import {
  getLastWorkspacePath,
  removeRecentWorkspace,
} from "./lib/recentWorkspaces";
import { useStore } from "./store";

const SIDEBAR_MIN = 180;
const SIDEBAR_MAX = 420;

export default function App() {
  const project = useStore((s) => s.project);
  const mainView = useStore((s) => s.mainView);
  const sidebarVisible = useStore((s) => s.sidebarVisible);
  const loadProject = useStore((s) => s.loadProject);
  const setError = useStore((s) => s.setError);
  useAppShortcuts();
  const [sidebarWidth, setSidebarWidth] = usePersistedNumber(
    "loris.sidebarWidth",
    240,
  );
  const shellRef = useRef<HTMLDivElement>(null);
  const [booting, setBooting] = useState(() => getLastWorkspacePath() != null);

  useEffect(() => {
    let cancelled = false;

    async function restore() {
      const last = getLastWorkspacePath();
      if (!last) {
        setBooting(false);
        return;
      }
      try {
        const snapshot = await api.openProject(last);
        if (cancelled) return;
        await loadProject(snapshot);
      } catch (e) {
        if (cancelled) return;
        removeRecentWorkspace(last);
        setError(
          `Could not reopen last workspace — choose another folder. (${String(e)})`,
        );
      } finally {
        if (!cancelled) setBooting(false);
      }
    }

    void restore();
    return () => {
      cancelled = true;
    };
  }, [loadProject, setError]);

  const onSidebarDelta = useCallback(
    (delta: number) => {
      setSidebarWidth((w) => {
        const max = Math.min(
          SIDEBAR_MAX,
          Math.floor((shellRef.current?.clientWidth ?? 1200) * 0.45),
        );
        return Math.min(max, Math.max(SIDEBAR_MIN, w + delta));
      });
    },
    [setSidebarWidth],
  );

  if (booting) {
    return (
      <div className="flex h-full flex-col">
        <TitleBar />
        <div className="flex min-h-0 flex-1 items-center justify-center text-[var(--text-muted)]">
          Opening last workspace…
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="flex h-full flex-col">
        <TitleBar />
        <div className="min-h-0 flex-1">
          <Welcome />
        </div>
        <ToastBanner />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <TitleBar />
      <EnvironmentBar />
      {mainView === "environments" ? (
        <EnvironmentsView />
      ) : (
        <div ref={shellRef} className="flex min-h-0 flex-1">
          {sidebarVisible && (
            <>
              <Sidebar width={sidebarWidth} />
              <ResizeHandle orientation="vertical" onDelta={onSidebarDelta} />
            </>
          )}
          <main className="flex min-w-0 flex-1 flex-col">
            <RequestTabs />
            <RequestEditor />
          </main>
        </div>
      )}
      <StatusBar />
      <VaultModal />
      <ToastBanner />
    </div>
  );
}
