import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import mascot from "../assets/loris-mascot.png";

export function TitleBar() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const win = getCurrentWindow();
    void win.isMaximized().then(setMaximized);
    const unsubs: Array<() => void> = [];
    void win.onResized(() => {
      void win.isMaximized().then(setMaximized);
    }).then((u) => unsubs.push(u));
    return () => {
      for (const u of unsubs) u();
    };
  }, []);

  async function minimize() {
    await getCurrentWindow().minimize();
  }

  async function toggleMaximize() {
    await getCurrentWindow().toggleMaximize();
    setMaximized(await getCurrentWindow().isMaximized());
  }

  async function close() {
    await getCurrentWindow().close();
  }

  return (
    <header
      className="relative flex h-9 shrink-0 items-center border-b border-[var(--border)] bg-[var(--bg-elevated)] select-none"
      data-tauri-drag-region
    >
      <div
        className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2"
        data-tauri-drag-region
      >
        <img
          src={mascot}
          alt=""
          className="h-5 w-5 object-contain [image-rendering:pixelated]"
          draggable={false}
        />
        <span className="text-[var(--font-size-sm)] font-bold tracking-tight text-[var(--text)]">
          Loris
        </span>
      </div>

      <div className="ml-auto flex h-full items-stretch">
        <button
          type="button"
          onClick={() => void minimize()}
          className="flex w-11 items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
          aria-label="Minimize"
          title="Minimize"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
            <path d="M1 5h8" stroke="currentColor" strokeWidth="1.2" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => void toggleMaximize()}
          className="flex w-11 items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
          aria-label={maximized ? "Restore" : "Maximize"}
          title={maximized ? "Restore" : "Maximize"}
        >
          {maximized ? (
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
              <path
                d="M3 2h5v5H3zM2 3v5h5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
              />
            </svg>
          ) : (
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
              <rect
                x="1.5"
                y="1.5"
                width="7"
                height="7"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
              />
            </svg>
          )}
        </button>
        <button
          type="button"
          onClick={() => void close()}
          className="flex w-11 items-center justify-center text-[var(--text-muted)] hover:bg-[var(--danger)] hover:text-white"
          aria-label="Close"
          title="Close"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
            <path
              d="M2 2l6 6M8 2L2 8"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
    </header>
  );
}
