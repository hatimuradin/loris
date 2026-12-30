import { open } from "@tauri-apps/plugin-dialog";
import { getCurrentWindow } from "@tauri-apps/api/window";

/**
 * Native folder picker safe for undecorated (frameless) windows.
 * On Windows WebView2, opening a system dialog while decorations are off
 * often freezes the webview to a blank/gray surface.
 */
export async function pickFolder(title: string): Promise<string | null> {
  const win = getCurrentWindow();
  let restored = false;

  async function restore() {
    if (restored) return;
    restored = true;
    try {
      await win.setDecorations(false);
    } catch {
      /* ignore */
    }
    try {
      await win.setFocus();
    } catch {
      /* ignore */
    }
  }

  try {
    try {
      await win.setDecorations(true);
    } catch {
      /* older capability / non-desktop — still try the dialog */
    }

    const selected = await open({
      directory: true,
      multiple: false,
      title,
    });

    await restore();

    if (!selected || Array.isArray(selected)) return null;
    return selected;
  } catch (e) {
    await restore();
    throw e;
  }
}
