import { useEffect, useMemo, useState } from "react";
import type { CollectionNode, RequestAuth } from "../types";
import { useStore } from "../store";
import * as api from "../lib/api";
import clsx from "clsx";
import { ContextMenu, type ContextMenuItem } from "./ContextMenu";
import { ConfirmDialog, PromptDialog } from "./AppDialog";
import { AuthEditor } from "./AuthEditor";

function MethodBadge({ method }: { method: string }) {
  const color =
    {
      GET: "var(--method-get)",
      POST: "var(--method-post)",
      PUT: "var(--method-put)",
      PATCH: "var(--method-patch)",
      DELETE: "var(--method-delete)",
      OPTIONS: "var(--method-options)",
      HEAD: "var(--method-head)",
    }[method.toUpperCase()] ?? "var(--text-muted)";
  return (
    <span
      className="w-9 shrink-0 text-[0.625rem] font-semibold leading-none tracking-wide"
      style={{ color }}
    >
      {method.toUpperCase()}
    </span>
  );
}

function FolderChevron({ open }: { open: boolean }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={clsx(
        "transition-transform duration-150",
        open ? "rotate-90" : "rotate-0",
      )}
      aria-hidden
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

function collectFolders(
  nodes: CollectionNode[],
  acc: { name: string; path: string }[] = [],
  prefix = "",
): { name: string; path: string }[] {
  for (const node of nodes) {
    if (node.kind === "folder") {
      const label = prefix ? `${prefix} / ${node.name}` : node.name;
      acc.push({ name: label, path: node.path });
      collectFolders(node.children, acc, label);
    }
  }
  return acc;
}

function filterTree(nodes: CollectionNode[], query: string): CollectionNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;
  const out: CollectionNode[] = [];
  for (const node of nodes) {
    if (node.kind === "folder") {
      const children = filterTree(node.children, q);
      if (node.name.toLowerCase().includes(q) || children.length > 0) {
        out.push({ ...node, children });
      }
    } else if (node.name.toLowerCase().includes(q)) {
      out.push(node);
    }
  }
  return out;
}

type MenuState = {
  x: number;
  y: number;
  items: ContextMenuItem[];
} | null;

let pendingClick: number | null = null;

function Tree({
  nodes,
  depth = 0,
  collapsed,
  onToggle,
  forceExpand,
  onContext,
}: {
  nodes: CollectionNode[];
  depth?: number;
  collapsed: Set<string>;
  onToggle: (path: string) => void;
  forceExpand: boolean;
  onContext: (e: React.MouseEvent, node: CollectionNode) => void;
}) {
  const selectedPath = useStore((s) => s.selectedPath);
  const selectRequest = useStore((s) => s.selectRequest);
  const openRequestInNewTab = useStore((s) => s.openRequestInNewTab);

  return (
    <ul className={clsx(depth === 0 ? "space-y-0.5" : "space-y-0")}>
      {nodes.map((node) => {
        if (node.kind === "folder") {
          const isOpen = forceExpand || !collapsed.has(node.path);
          const hasChildren = (node.children?.length ?? 0) > 0;
          return (
            <li key={node.path}>
              <div
                className="flex cursor-default items-center gap-0.5 rounded px-1 py-1 hover:bg-[var(--bg-hover)]"
                onContextMenu={(e) => onContext(e, node)}
              >
                <button
                  type="button"
                  className={clsx(
                    "flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--text-muted)]",
                    hasChildren
                      ? "hover:bg-[var(--bg)] hover:text-[var(--text)]"
                      : "opacity-30",
                  )}
                  aria-label={isOpen ? "Collapse folder" : "Expand folder"}
                  aria-expanded={isOpen}
                  disabled={!hasChildren}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (hasChildren) onToggle(node.path);
                  }}
                >
                  {hasChildren ? <FolderChevron open={isOpen} /> : null}
                </button>
                <span className="min-w-0 truncate text-[var(--font-size-sm)] font-medium text-[var(--text)]">
                  {node.name}
                </span>
              </div>
              {isOpen && hasChildren && (
                <div className="ml-[9px] border-l border-[var(--border-strong)] pl-2">
                  <Tree
                    nodes={node.children}
                    depth={depth + 1}
                    collapsed={collapsed}
                    onToggle={onToggle}
                    forceExpand={forceExpand}
                    onContext={onContext}
                  />
                </div>
              )}
            </li>
          );
        }

        return (
          <li key={node.path}>
            <button
              onClick={() => {
                if (pendingClick != null) window.clearTimeout(pendingClick);
                pendingClick = window.setTimeout(() => {
                  pendingClick = null;
                  selectRequest(node);
                }, 250);
              }}
              onDoubleClick={(e) => {
                e.preventDefault();
                if (pendingClick != null) {
                  window.clearTimeout(pendingClick);
                  pendingClick = null;
                }
                openRequestInNewTab(node);
              }}
              onContextMenu={(e) => onContext(e, node)}
              className={clsx(
                "flex w-full items-center gap-1.5 rounded px-1 py-1 text-left hover:bg-[var(--bg-hover)]",
                selectedPath === node.path && "bg-[var(--active-row)]",
              )}
              title="Click to open · double-click for new tab"
            >
              <MethodBadge method={node.request?.method ?? "GET"} />
              <span className="min-w-0 truncate text-[var(--font-size-xs)] leading-snug text-[var(--text)]">
                {node.name}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function Sidebar({ width }: { width: number }) {
  const project = useStore((s) => s.project);
  const loadProject = useStore((s) => s.loadProject);
  const selectRequest = useStore((s) => s.selectRequest);
  const selectedPath = useStore((s) => s.selectedPath);
  const setError = useStore((s) => s.setError);
  const showToast = useStore((s) => s.showToast);
  const [menu, setMenu] = useState<MenuState>(null);
  const [plusOpen, setPlusOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [prompt, setPrompt] = useState<{
    title: string;
    initial: string;
    confirmLabel: string;
    onSubmit: (name: string) => void;
  } | null>(null);
  const [confirm, setConfirm] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);
  const [folderAuth, setFolderAuth] = useState<{
    path: string;
    name: string;
    auth: RequestAuth;
  } | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());

  function toggleFolder(path: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  const folders = useMemo(
    () => (project ? collectFolders(project.collections) : []),
    [project],
  );

  const visibleCollections = useMemo(
    () => (project ? filterTree(project.collections, search) : []),
    [project, search],
  );

  useEffect(() => {
    if (!plusOpen) return;
    function onDown() {
      setPlusOpen(false);
    }
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [plusOpen]);

  if (!project) return null;

  const root = project.root;
  // In a workspace, create under the first collection instead of the workspace root.
  const defaultParent =
    project.format === "workspace"
      ? (project.collections.find((c) => c.kind === "folder")?.path ?? "")
      : "";

  async function run(
    action: () => Promise<Awaited<ReturnType<typeof api.openProject>>>,
    ok?: string,
  ) {
    try {
      const snapshot = await action();
      await loadProject(snapshot);
      if (ok) showToast(ok);
    } catch (e) {
      setError(String(e));
    }
  }

  function askName(
    title: string,
    initial: string,
    confirmLabel: string,
    onSubmit: (name: string) => void,
  ) {
    setPrompt({ title, initial, confirmLabel, onSubmit });
  }

  function openRootPlus(e: React.MouseEvent) {
    e.stopPropagation();
    setPlusOpen(false);
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          kind: "item",
          label: "New request",
          onClick: () => {
            askName("New request", "New Request", "Create", (name) => {
              void run(
                () => api.createRequest(root, defaultParent, name, "GET"),
                `Created ${name}`,
              );
            });
          },
        },
        {
          kind: "item",
          label: "New folder",
          onClick: () => {
            askName("New folder", "New Folder", "Create", (name) => {
              void run(
                () => api.createFolder(root, defaultParent, name),
                `Created folder ${name}`,
              );
            });
          },
        },
      ],
    });
  }

  function onContext(e: React.MouseEvent, node: CollectionNode) {
    e.preventDefault();
    e.stopPropagation();

    if (node.kind === "folder") {
      setMenu({
        x: e.clientX,
        y: e.clientY,
        items: [
          {
            kind: "item",
            label: "New request",
            onClick: () => {
              askName("New request", "New Request", "Create", (name) => {
                void run(
                  () => api.createRequest(root, node.path, name, "GET"),
                  `Created ${name}`,
                );
              });
            },
          },
          {
            kind: "item",
            label: "New folder",
            onClick: () => {
              askName("New folder", "New Folder", "Create", (name) => {
                void run(
                  () => api.createFolder(root, node.path, name),
                  `Created folder ${name}`,
                );
              });
            },
          },
          {
            kind: "item",
            label: "Auth…",
            onClick: () => {
              setFolderAuth({
                path: node.path,
                name: node.name,
                auth: node.auth ?? { mode: "none" },
              });
            },
          },
          { kind: "sep" },
          {
            kind: "item",
            label: "Rename",
            onClick: () => {
              askName("Rename folder", node.name, "Rename", (name) => {
                if (name === node.name) return;
                void run(
                  () => api.renameItem(root, node.path, name),
                  `Renamed to ${name}`,
                );
              });
            },
          },
          {
            kind: "item",
            label: "Clone",
            onClick: () =>
              void run(
                () => api.cloneFolder(root, node.path),
                `Cloned ${node.name}`,
              ),
          },
          {
            kind: "submenu",
            label: "Move to",
            children: [
              {
                label: "Collection root",
                onClick: () =>
                  void run(
                    () => api.moveItem(root, node.path, ""),
                    "Moved to root",
                  ),
              },
              ...folders
                .filter((f) => f.path !== node.path && !f.path.startsWith(`${node.path}/`))
                .map((f) => ({
                  label: f.name,
                  onClick: () =>
                    void run(
                      () => api.moveItem(root, node.path, f.path),
                      `Moved to ${f.name}`,
                    ),
                })),
            ],
          },
          { kind: "sep" },
          {
            kind: "item",
            label: "Delete",
            danger: true,
            onClick: () => {
              setConfirm({
                title: "Delete folder",
                message: `Delete folder “${node.name}” and its contents?`,
                onConfirm: () => {
                  void run(
                    () => api.deleteItem(root, node.path),
                    `Deleted ${node.name}`,
                  );
                },
              });
            },
          },
        ],
      });
      return;
    }

    // request
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          kind: "item",
          label: "Open",
          onClick: () => selectRequest(node),
        },
        {
          kind: "item",
          label: "Clone",
          onClick: () =>
            void run(
              () => api.cloneRequest(root, node.path),
              `Cloned ${node.name}`,
            ),
        },
        {
          kind: "item",
          label: "Rename",
          onClick: () => {
            askName("Rename request", node.name, "Rename", (name) => {
              if (name === node.name) return;
              void run(
                () => api.renameItem(root, node.path, name),
                `Renamed to ${name}`,
              );
            });
          },
        },
        {
          kind: "submenu",
          label: "Move to",
          children: [
            {
              label: "Collection root",
              onClick: () =>
                void run(
                  () => api.moveItem(root, node.path, ""),
                  "Moved to root",
                ),
            },
            ...folders.map((f) => ({
              label: f.name,
              onClick: () =>
                void run(
                  () => api.moveItem(root, node.path, f.path),
                  `Moved to ${f.name}`,
                ),
            })),
          ],
        },
        { kind: "sep" },
        {
          kind: "item",
          label: "Delete",
          danger: true,
          onClick: () => {
            setConfirm({
              title: "Delete request",
              message: `Delete request “${node.name}”?`,
              onConfirm: () => {
                void run(async () => {
                  const snap = await api.deleteItem(root, node.path);
                  if (selectedPath === node.path) {
                    useStore.setState({ selectedPath: null });
                  }
                  return snap;
                }, `Deleted ${node.name}`);
              },
            });
          },
        },
      ],
    });
  }

  return (
    <aside
      className="flex h-full shrink-0 flex-col bg-[var(--bg-elevated)]"
      style={{ width }}
      onContextMenu={(e) => {
        // Empty area → same as +
        if ((e.target as HTMLElement).closest("button, [role='menu']")) return;
        e.preventDefault();
        openRootPlus(e);
      }}
    >
      <div className="flex items-center gap-2 border-b border-[var(--border)] px-3 py-2.5">
        <div className="min-w-0 flex-1 truncate font-medium">{project.meta.name}</div>
        <button
          type="button"
          className={`flex h-6 w-6 items-center justify-center rounded border border-[var(--border)] hover:bg-[var(--bg-hover)] ${
            searchOpen ? "text-[var(--accent-text)]" : "text-[var(--text)]"
          }`}
          title="Search collection"
          aria-label="Search collection"
          onClick={() => {
            setSearchOpen((v) => {
              if (v) setSearch("");
              return !v;
            });
            setPlusOpen(false);
            setMenu(null);
          }}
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
            <circle cx="11" cy="11" r="7" />
            <path d="M21 21l-4.3-4.3" />
          </svg>
        </button>
        <div className="relative">
          <button
            type="button"
            className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border)] text-[var(--text)] hover:bg-[var(--bg-hover)]"
            title="Add request or folder"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setPlusOpen((v) => !v);
              setMenu(null);
            }}
          >
            +
          </button>
          {plusOpen && (
            <div
              className="absolute top-full right-0 z-50 mt-1 min-w-[150px] rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg-elevated)] py-1 text-[var(--font-size-sm)]"
              style={{ boxShadow: "var(--shadow-md)" }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="block w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)]"
                onClick={() => {
                  setPlusOpen(false);
                  askName("New request", "New Request", "Create", (name) => {
                    void run(
                      () => api.createRequest(root, defaultParent, name, "GET"),
                      `Created ${name}`,
                    );
                  });
                }}
              >
                New request
              </button>
              <button
                type="button"
                className="block w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)]"
                onClick={() => {
                  setPlusOpen(false);
                  askName("New folder", "New Folder", "Create", (name) => {
                    void run(
                      () => api.createFolder(root, defaultParent, name),
                      `Created folder ${name}`,
                    );
                  });
                }}
              >
                New folder
              </button>
            </div>
          )}
        </div>
      </div>
      {searchOpen && (
        <div className="border-b border-[var(--border)] px-2 py-1.5">
          <input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search requests…"
            className="field w-full px-2 py-1 text-[var(--font-size-sm)]"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setSearch("");
                setSearchOpen(false);
              }
            }}
          />
        </div>
      )}
      <div className="flex-1 overflow-auto p-2">
        {project.collections.length === 0 ? (
          <p className="px-2 text-[var(--text-muted)]">
            No requests yet — use + to add one
          </p>
        ) : visibleCollections.length === 0 ? (
          <p className="px-2 text-[var(--text-muted)]">No matches</p>
        ) : (
          <Tree
            nodes={visibleCollections}
            collapsed={collapsed}
            onToggle={toggleFolder}
            forceExpand={search.trim().length > 0}
            onContext={onContext}
          />
        )}
      </div>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={menu.items}
          onClose={() => setMenu(null)}
        />
      )}
      <PromptDialog
        open={!!prompt}
        title={prompt?.title ?? ""}
        initial={prompt?.initial ?? ""}
        confirmLabel={prompt?.confirmLabel ?? "OK"}
        onClose={() => setPrompt(null)}
        onSubmit={(name) => {
          const action = prompt?.onSubmit;
          setPrompt(null);
          action?.(name);
        }}
      />
      <ConfirmDialog
        open={!!confirm}
        title={confirm?.title ?? ""}
        message={confirm?.message ?? ""}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          const action = confirm?.onConfirm;
          setConfirm(null);
          action?.();
        }}
      />
      {folderAuth && (
        <FolderAuthDialog
          folderName={folderAuth.name}
          auth={folderAuth.auth}
          onClose={() => setFolderAuth(null)}
          onSave={async (auth) => {
            try {
              const snap = await api.setFolderAuth(
                root,
                folderAuth.path,
                auth,
              );
              await loadProject(snap);
              showToast(`Updated auth for ${folderAuth.name}`);
              setFolderAuth(null);
            } catch (e) {
              setError(String(e));
            }
          }}
        />
      )}
    </aside>
  );
}

function FolderAuthDialog({
  folderName,
  auth,
  onClose,
  onSave,
}: {
  folderName: string;
  auth: RequestAuth;
  onClose: () => void;
  onSave: (auth: RequestAuth) => void | Promise<void>;
}) {
  const [draft, setDraft] = useState<RequestAuth>(auth);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-6"
      style={{ background: "var(--modal-backdrop)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        className="flex max-h-[min(85vh,36rem)] w-full max-w-lg flex-col rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg-elevated)]"
        style={{ boxShadow: "var(--shadow-md)" }}
        role="dialog"
        aria-label="Folder auth"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="border-b border-[var(--border)] px-4 py-3 text-[var(--font-size-md)] font-medium">
          Auth · {folderName}
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-4">
          <AuthEditor auth={draft} onChange={setDraft} />
        </div>
        <div className="flex justify-end gap-2 border-t border-[var(--border)] px-4 py-3">
          <button type="button" onClick={onClose} className="btn-secondary px-3 py-1.5">
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            className="btn-primary px-3 py-1.5 disabled:opacity-50"
            onClick={() => {
              setBusy(true);
              void Promise.resolve(onSave(draft)).finally(() => setBusy(false));
            }}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
