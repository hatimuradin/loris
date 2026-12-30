<p align="center">
  <img src="src/assets/loris-mascot.png" alt="Loris mascot" width="160" />
</p>

# Loris

**Free forever** desktop API client for Windows, macOS, and Linux.

Collections and environments live as YAML in your git repo. Secrets stay in a local encrypted vault — never committed. No accounts, no cloud lock-in, no paid tiers planned.

**Download:** [Latest release](https://github.com/hatimuradin/loris/releases/latest) · [All releases](https://github.com/hatimuradin/loris/releases)

| Platform | Typical installers (from each release) |
| --- | --- |
| **Windows** | `.msi` / `.exe` (NSIS) |
| **macOS** | `.dmg` / `.app` (Apple Silicon + Intel when built) |
| **Linux** | `.AppImage` / `.deb` (Ubuntu and most desktop distros) |

> First release artifacts appear after the release workflow finishes (see [Releases](#releases)). Until then, build from source below.

---

## Why Loris

- **Always free** — MIT licensed; the product stays free for everyone.
- **Git-native** — requests are files you can diff, review, and branch.
- **Secrets stay local** — Argon2id + AES-256-GCM vault in OS app data, referenced as `{{@name}}`.
- **Folder-based collections** — open a collection or workspace folder and get to work.

---

## Features

### Collections & workspaces
- Open a collection folder (`opencollection.yml`) or a multi-collection **`workspace.yml`**
- Folder tree with expand/collapse, search, context menus, and create/clone/delete
- Session restore — last workspace reopens on launch
- Resizable sidebar and request/response panes (sizes remembered)
- Toggle the left sidebar from the toolbar (Ctrl+B)

### Requests
- Methods, URL with `{{env}}` highlighting, Query / Headers / **Auth** / Body editors
- Auth: inherit from folder, none, Bearer, Basic, API key (header or query) — secrets via `{{@…}}`
- Folder-level auth with inherit from parent folders
- Send with timing, status, headers, and pretty JSON body
- Copy as cURL / fetch-style snippets
- Tabs, Ctrl+Enter send, Ctrl+S save

### Environments & secrets
- Environment switcher with plain vars and vault-backed secrets
- Interpolation: `{{base_url}}`, `{{@apiKey}}`, and env aliases like `vault:apiKey`
- Save guard blocks writing raw vault values into YAML

### Desktop UX
- Custom title bar, light/dark theme, git branch indicator
- Styled in-app dialogs (safe with the frameless window)

### Not in v0.1
Scripting/tests runner, GraphQL, gRPC, cloud sync.

---

## Quick start (from source)

**Prerequisites:** Node.js 20+, Rust stable, and a system webview (WebView2 on Windows, WebKitGTK on Linux, system WebView on macOS).

```bash
git clone https://github.com/hatimuradin/loris.git
cd loris
npm install
npm run tauri dev
```

Try **Open** → `examples/sample-api`.

```bash
npm run tauri build
```

Installers land under `src-tauri/target/release/bundle/`.

---

## Workspaces

```text
my-workspace/
  workspace.yml
  collections/
    api-a/opencollection.yml
    api-b/opencollection.yml
  environments/
    local.yml
```

Open a folder with `workspace.yml`, or create one from Welcome / the workspace switcher. Single collection folders still work.

### Secrets (`{{@name}}`)

1. Create/unlock the vault from the status bar; add a secret e.g. `apiKey`.
2. Use it in headers, auth, or body:

```yaml
headers:
  - name: apiKey
    value: "{{@apiKey}}"
```

Vault files live under the OS data directory (`…/loris/vaults/…`), not in git.

---

## Releases

Installers are built by GitHub Actions on:

- **windows-latest** → Windows x64
- **macos-latest** → Apple Silicon + Intel
- **ubuntu-22.04** → Linux x64 (AppImage + deb)

### Publish a new version

1. Bump `version` in `src-tauri/tauri.conf.json` and `package.json`.
2. Commit, then tag and push:

```bash
git tag v0.2.0
git push origin v0.2.0
```

3. The **Release** workflow builds all platforms and attaches artifacts to a GitHub Release (draft by default — publish it when ready).
4. You can also run **Actions → Release → Run workflow** manually.

**Notes**

- macOS builds without an Apple Developer certificate are **ad-hoc signed**; users may need to right-click → Open the first time (Gatekeeper).
- Windows SmartScreen may warn on unsigned builds until you add code signing.
- Linux: prefer `.AppImage` for a portable binary, or `.deb` on Debian/Ubuntu.

---

## Stack

Tauri 2 · React · TypeScript · Vite · Rust · Tailwind

## License

[MIT](./LICENSE) — free to use, modify, and redistribute. Loris is intended to remain free software.

## Author

[hatimuradin](https://github.com/hatimuradin)
