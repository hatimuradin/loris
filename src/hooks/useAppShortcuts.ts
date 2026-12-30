import { useEffect } from "react";
import type { CollectionNode } from "../types";
import * as api from "../lib/api";
import { useStore } from "../store";

function findNewestRequest(
  nodes: CollectionNode[],
  name: string,
): CollectionNode | null {
  let best: CollectionNode | null = null;
  for (const node of nodes) {
    if (node.kind === "request" && node.request && node.name.startsWith(name)) {
      if (!best || node.path > best.path) best = node;
    }
    if (node.children?.length) {
      const child = findNewestRequest(node.children, name);
      if (child && (!best || child.path > best.path)) best = child;
    }
  }
  return best;
}

export function useAppShortcuts() {
  useEffect(() => {
    async function onKey(e: KeyboardEvent) {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;

      const key = e.key.toLowerCase();
      const store = useStore.getState();
      if (!store.project) return;

      if (key === "enter") {
        e.preventDefault();
        await store.send();
        return;
      }

      if (key === "s") {
        e.preventDefault();
        await store.save();
        return;
      }

      if (key === "e") {
        e.preventDefault();
        store.setMainView("environments");
        return;
      }

      if (key === "b") {
        e.preventDefault();
        store.toggleSidebar();
        return;
      }

      if (key === "n") {
        e.preventDefault();
        try {
          const name = "New Request";
          const snapshot = await api.createRequest(
            store.project.root,
            "",
            name,
            "GET",
          );
          await store.loadProject(snapshot);
          const created = findNewestRequest(snapshot.collections, name);
          if (created) store.selectRequest(created);
          store.showToast(`Created ${name}`);
        } catch (err) {
          store.setError(String(err));
        }
      }
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
