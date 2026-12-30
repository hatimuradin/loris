export type ThemeMode = "light" | "dark";

const STORAGE_KEY = "loris.theme";

export function getStoredTheme(): ThemeMode {
  const value = localStorage.getItem(STORAGE_KEY);
  if (value === "light" || value === "dark") return value;
  if (value === "system") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function applyTheme(mode: ThemeMode) {
  document.documentElement.classList.remove("light", "dark");
  document.documentElement.classList.add(mode);
  localStorage.setItem(STORAGE_KEY, mode);
  return mode;
}

export function toggleThemeMode(mode: ThemeMode): ThemeMode {
  return mode === "light" ? "dark" : "light";
}
