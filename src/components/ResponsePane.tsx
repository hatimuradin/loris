import { useMemo, useState } from "react";
import { useStore } from "../store";

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function ShortcutTips() {
  const tips = [
    { keys: "Ctrl + Enter", action: "Send request" },
    { keys: "Ctrl + N", action: "New request" },
    { keys: "Ctrl + E", action: "Edit environments" },
    { keys: "Ctrl + S", action: "Save request" },
  ];

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
      <div>
        <div className="mb-1 text-[var(--font-size-md)] text-[var(--text)]">
          Response
        </div>
        <p className="text-[var(--font-size-sm)] text-[var(--text-muted)]">
          Press Send to see the result here
        </p>
      </div>
      <ul className="w-full max-w-xs space-y-2 text-left">
        {tips.map((tip) => (
          <li
            key={tip.keys}
            className="flex items-center justify-between gap-3 text-[var(--font-size-sm)]"
          >
            <kbd className="rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[var(--font-size-xs)] text-[var(--text)]">
              {tip.keys}
            </kbd>
            <span className="text-[var(--text-muted)]">{tip.action}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ResponsePane() {
  const response = useStore((s) => s.response);
  const error = useStore((s) => s.error);
  const sending = useStore((s) => s.sending);
  const [tab, setTab] = useState<"body" | "headers">("body");

  const prettyBody = useMemo(() => {
    if (!response) return "";
    if (response.bodyJson != null) {
      try {
        return JSON.stringify(response.bodyJson, null, 2);
      } catch {
        return response.body;
      }
    }
    return response.body;
  }, [response]);

  if (sending) {
    return (
      <div className="flex flex-1 items-center justify-center text-[var(--text-muted)]">
        Sending…
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex-1 overflow-auto p-4">
        <div className="rounded border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3 py-2 text-[var(--danger)] whitespace-pre-wrap">
          {error}
        </div>
      </div>
    );
  }

  if (!response) {
    return <ShortcutTips />;
  }

  const ok = response.status >= 200 && response.status < 300;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-[var(--border)] px-4 py-2">
        <span
          className="font-semibold"
          style={{ color: ok ? "var(--success)" : "var(--danger)" }}
        >
          {response.status} {response.statusText}
        </span>
        <span className="text-[var(--text-muted)]">{response.elapsedMs} ms</span>
        <span className="text-[var(--text-muted)]">
          {formatBytes(response.sizeBytes)}
        </span>
        <span className="truncate text-[var(--text-muted)]">{response.url}</span>
      </div>
      <div className="flex gap-1 px-4 pt-2">
        {(
          [
            ["body", "Body"],
            ["headers", "Headers"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`rounded px-3 py-1 ${
              tab === id
                ? "bg-[var(--bg-surface)] text-[var(--text)]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4">
        {tab === "body" ? (
          <pre className="whitespace-pre-wrap break-words font-mono text-[var(--text)]">
            {prettyBody || "(empty)"}
          </pre>
        ) : (
          <table className="w-full text-left">
            <tbody>
              {response.headers.map((h, i) => (
                <tr
                  key={`${h.key}-${i}`}
                  className="border-b border-[var(--border-subtle)]"
                >
                  <td className="py-1 pr-4 align-top font-mono text-[var(--accent-text)]">
                    {h.key}
                  </td>
                  <td className="py-1 font-mono text-[var(--text-muted)] break-all">
                    {h.value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
