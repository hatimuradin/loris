import { useState } from "react";
import * as api from "../lib/api";
import { useStore } from "../store";

export function VaultModal() {
  const open = useStore((s) => s.vaultModalOpen);
  const setOpen = useStore((s) => s.setVaultModalOpen);
  const project = useStore((s) => s.project);
  const vault = useStore((s) => s.vault);
  const refreshVault = useStore((s) => s.refreshVault);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [secretName, setSecretName] = useState("");
  const [secretValue, setSecretValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open || !project) return null;

  async function createVault() {
    if (password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const status = await api.vaultCreate(project!.root, password);
      useStore.setState({ vault: status });
      setPassword("");
      setConfirm("");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function unlockVault() {
    setBusy(true);
    setError(null);
    try {
      const status = await api.vaultUnlock(project!.root, password);
      useStore.setState({ vault: status });
      setPassword("");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function lockVault() {
    setBusy(true);
    try {
      const status = await api.vaultLock(project!.root);
      useStore.setState({ vault: status });
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function addSecret() {
    if (!secretName.trim()) {
      setError("Secret name required");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const status = await api.vaultSetSecret(
        project!.root,
        secretName.trim(),
        secretValue,
      );
      useStore.setState({ vault: status });
      setSecretName("");
      setSecretValue("");
      await refreshVault();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function removeSecret(name: string) {
    setBusy(true);
    setError(null);
    try {
      const status = await api.vaultDeleteSecret(project!.root, name);
      useStore.setState({ vault: status });
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "var(--modal-backdrop)" }}
    >
      <div
        className="w-full max-w-md rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg-elevated)]"
        style={{ boxShadow: "var(--shadow-md)" }}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
          <h2 className="font-medium">Local vault</h2>
          <button
            onClick={() => setOpen(false)}
            className="text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            ×
          </button>
        </div>
        <div className="space-y-4 p-4">
          <p className="text-[var(--text-muted)]">
            Secrets stay in the OS app data directory, encrypted with your
            password (Argon2id + AES-256-GCM) — never in git. Use{" "}
            <code className="text-[var(--accent-text)]">{"{{@apiKey}}"}</code>{" "}
            in URLs/headers/body, or wire env vars with{" "}
            <code className="text-[var(--accent-text)]">{"$secret: name"}</code>.
          </p>

          {!vault?.exists && (
            <div className="space-y-2">
              <input
                type="password"
                placeholder="New password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field w-full px-3 py-2"
              />
              <input
                type="password"
                placeholder="Confirm password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="field w-full px-3 py-2"
              />
              <button
                disabled={busy}
                onClick={() => void createVault()}
                className="btn-primary px-3 py-2"
              >
                Create vault
              </button>
            </div>
          )}

          {vault?.exists && !vault.unlocked && (
            <div className="space-y-2">
              <input
                type="password"
                placeholder="Vault password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field w-full px-3 py-2"
              />
              <button
                disabled={busy}
                onClick={() => void unlockVault()}
                className="btn-primary px-3 py-2"
              >
                Unlock
              </button>
            </div>
          )}

          {vault?.unlocked && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[var(--success)]">Unlocked</span>
                <button
                  onClick={() => void lockVault()}
                  className="text-[var(--text-muted)] hover:text-[var(--text)]"
                >
                  Lock
                </button>
              </div>
              <ul className="space-y-1 rounded border border-[var(--border)] p-2">
                {vault.secretNames.length === 0 && (
                  <li className="text-[var(--text-muted)]">No secrets yet</li>
                )}
                {vault.secretNames.map((name) => (
                  <li
                    key={name}
                    className="flex items-center justify-between gap-2 py-1"
                  >
                    <code>{name}</code>
                    <button
                      onClick={() => void removeSecret(name)}
                      className="text-[var(--danger)]"
                    >
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
              <div className="space-y-2 border-t border-[var(--border)] pt-3">
                <input
                  placeholder="Secret name (e.g. apiKey)"
                  value={secretName}
                  onChange={(e) => setSecretName(e.target.value)}
                  className="field w-full px-3 py-2"
                />
                <input
                  type="password"
                  placeholder="Secret value"
                  value={secretValue}
                  onChange={(e) => setSecretValue(e.target.value)}
                  className="field w-full px-3 py-2"
                />
                <button
                  disabled={busy}
                  onClick={() => void addSecret()}
                  className="btn-secondary px-3 py-2"
                >
                  Add / update secret
                </button>
              </div>
            </div>
          )}

          {error && (
            <p className="rounded border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-2 py-1.5 text-[var(--danger)]">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
