#![allow(non_snake_case)]

mod auth;
mod bruno;
mod collection_ops;
mod http_client;
mod interpolate;
mod models;
mod project;
mod vault_store;
mod workspace;

use models::{
    EnvironmentFile, GitInfo, HttpResponseView, ProjectSnapshot, RequestAuth,
    SaveEnvironmentInput, SaveRequestInput, SendRequestInput, VaultStatus,
};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::State;
use vault_store::VaultStore;

struct AppState {
    /// In-memory unlocked vaults keyed by project root, plus password for re-save.
    vaults: Mutex<std::collections::HashMap<String, (VaultStore, String)>>,
}

fn map_err(err: impl ToString) -> String {
    err.to_string()
}

#[tauri::command]
fn open_project(path: String) -> Result<ProjectSnapshot, String> {
    project::open_project(PathBuf::from(path).as_path()).map_err(map_err)
}

#[tauri::command]
fn init_project(path: String, name: String) -> Result<ProjectSnapshot, String> {
    project::init_project(PathBuf::from(path).as_path(), &name).map_err(map_err)
}

#[tauri::command]
fn init_workspace(path: String, name: String) -> Result<ProjectSnapshot, String> {
    workspace::init_workspace(PathBuf::from(path).as_path(), &name).map_err(map_err)
}

#[tauri::command]
fn get_folder_auth(projectRoot: String, relativePath: String) -> Result<RequestAuth, String> {
    Ok(auth::load_folder_auth(
        PathBuf::from(projectRoot).as_path(),
        &relativePath,
    ))
}

#[tauri::command]
fn set_folder_auth(
    projectRoot: String,
    relativePath: String,
    authConfig: RequestAuth,
) -> Result<ProjectSnapshot, String> {
    let root = PathBuf::from(&projectRoot);
    auth::save_folder_auth(root.as_path(), &relativePath, &authConfig).map_err(map_err)?;
    project::open_project(root.as_path()).map_err(map_err)
}

#[tauri::command]
fn save_request(
    state: State<'_, AppState>,
    input: SaveRequestInput,
    vaultPassword: Option<String>,
) -> Result<(), String> {
    let yaml = serde_yaml::to_string(&input.request).map_err(map_err)?;
    let root = PathBuf::from(&input.project_root);
    let password = vaultPassword.or_else(|| {
        state
            .vaults
            .lock()
            .ok()
            .and_then(|g| g.get(&input.project_root).map(|(_, p)| p.clone()))
    });
    project::ensure_not_secret_leak(&yaml, &root, password.as_deref()).map_err(map_err)?;
    project::save_request(input).map_err(map_err)
}

#[tauri::command]
fn save_environment(
    state: State<'_, AppState>,
    input: SaveEnvironmentInput,
    vaultPassword: Option<String>,
) -> Result<(), String> {
    let yaml = serde_yaml::to_string(&input.environment).map_err(map_err)?;
    let root = PathBuf::from(&input.project_root);
    let password = vaultPassword.or_else(|| {
        state
            .vaults
            .lock()
            .ok()
            .and_then(|g| g.get(&input.project_root).map(|(_, p)| p.clone()))
    });
    project::ensure_not_secret_leak(&yaml, &root, password.as_deref()).map_err(map_err)?;
    project::save_environment(input).map_err(map_err)
}

#[tauri::command]
async fn send_request(
    state: State<'_, AppState>,
    mut input: SendRequestInput,
) -> Result<HttpResponseView, String> {
    if input.vault_password.is_none() {
        if let Ok(guard) = state.vaults.lock() {
            if let Some((_, password)) = guard.get(&input.project_root) {
                input.vault_password = Some(password.clone());
            }
        }
    }
    http_client::send_request(input).await.map_err(map_err)
}

#[tauri::command]
fn vault_status(state: State<'_, AppState>, projectRoot: String) -> Result<VaultStatus, String> {
    let root = PathBuf::from(&projectRoot);
    let exists = vault_store::vault_exists(&root);
    let unlocked = state
        .vaults
        .lock()
        .map_err(map_err)?
        .get(&projectRoot)
        .map(|(v, _)| v.is_unlocked())
        .unwrap_or(false);
    let secret_names = if unlocked {
        state
            .vaults
            .lock()
            .map_err(map_err)?
            .get(&projectRoot)
            .map(|(v, _)| v.secret_names())
            .unwrap_or_default()
    } else {
        vec![]
    };
    Ok(VaultStatus {
        exists,
        unlocked,
        secret_names,
    })
}

#[tauri::command]
fn vault_create(
    state: State<'_, AppState>,
    projectRoot: String,
    password: String,
) -> Result<VaultStatus, String> {
    let root = PathBuf::from(&projectRoot);
    let path = vault_store::vault_path_for_project(&root).map_err(map_err)?;
    if path.exists() {
        return Err("vault already exists".into());
    }
    let store = VaultStore::create(&path, &password).map_err(map_err)?;
    let names = store.secret_names();
    state
        .vaults
        .lock()
        .map_err(map_err)?
        .insert(projectRoot, (store, password));
    Ok(VaultStatus {
        exists: true,
        unlocked: true,
        secret_names: names,
    })
}

#[tauri::command]
fn vault_unlock(
    state: State<'_, AppState>,
    projectRoot: String,
    password: String,
) -> Result<VaultStatus, String> {
    let root = PathBuf::from(&projectRoot);
    let path = vault_store::vault_path_for_project(&root).map_err(map_err)?;
    let store = VaultStore::unlock(&path, &password).map_err(map_err)?;
    let names = store.secret_names();
    state
        .vaults
        .lock()
        .map_err(map_err)?
        .insert(projectRoot, (store, password));
    Ok(VaultStatus {
        exists: true,
        unlocked: true,
        secret_names: names,
    })
}

#[tauri::command]
fn vault_lock(state: State<'_, AppState>, projectRoot: String) -> Result<VaultStatus, String> {
    let mut guard = state.vaults.lock().map_err(map_err)?;
    if let Some((store, _)) = guard.get_mut(&projectRoot) {
        store.lock();
    }
    guard.remove(&projectRoot);
    Ok(VaultStatus {
        exists: vault_store::vault_exists(PathBuf::from(&projectRoot).as_path()),
        unlocked: false,
        secret_names: vec![],
    })
}

#[tauri::command]
fn vault_set_secret(
    state: State<'_, AppState>,
    projectRoot: String,
    name: String,
    value: String,
) -> Result<VaultStatus, String> {
    let mut guard = state.vaults.lock().map_err(map_err)?;
    let (store, password) = guard
        .get_mut(&projectRoot)
        .ok_or_else(|| "vault is locked".to_string())?;
    store.set(name, value).map_err(map_err)?;
    let path = vault_store::vault_path_for_project(PathBuf::from(&projectRoot).as_path())
        .map_err(map_err)?;
    store.save(&path, password).map_err(map_err)?;
    Ok(VaultStatus {
        exists: true,
        unlocked: true,
        secret_names: store.secret_names(),
    })
}

#[tauri::command]
fn vault_delete_secret(
    state: State<'_, AppState>,
    projectRoot: String,
    name: String,
) -> Result<VaultStatus, String> {
    let mut guard = state.vaults.lock().map_err(map_err)?;
    let (store, password) = guard
        .get_mut(&projectRoot)
        .ok_or_else(|| "vault is locked".to_string())?;
    store.delete(&name).map_err(map_err)?;
    let path = vault_store::vault_path_for_project(PathBuf::from(&projectRoot).as_path())
        .map_err(map_err)?;
    store.save(&path, password).map_err(map_err)?;
    Ok(VaultStatus {
        exists: true,
        unlocked: true,
        secret_names: store.secret_names(),
    })
}

#[tauri::command]
fn read_environment(path: String) -> Result<EnvironmentFile, String> {
    project::read_environment_file(PathBuf::from(path).as_path()).map_err(map_err)
}

#[tauri::command]
fn export_to_bruno(path: String) -> Result<ProjectSnapshot, String> {
    project::export_to_bruno(PathBuf::from(path).as_path()).map_err(map_err)
}

#[tauri::command]
fn create_folder(
    projectRoot: String,
    parentRelative: String,
    name: String,
) -> Result<ProjectSnapshot, String> {
    collection_ops::create_folder(
        PathBuf::from(projectRoot).as_path(),
        &parentRelative,
        &name,
    )
    .map_err(map_err)
}

#[tauri::command]
fn create_request(
    projectRoot: String,
    parentRelative: String,
    name: String,
    method: String,
) -> Result<ProjectSnapshot, String> {
    collection_ops::create_request(
        PathBuf::from(projectRoot).as_path(),
        &parentRelative,
        &name,
        &method,
    )
    .map_err(map_err)
}

#[tauri::command]
fn clone_request(projectRoot: String, relativePath: String) -> Result<ProjectSnapshot, String> {
    collection_ops::clone_request(PathBuf::from(projectRoot).as_path(), &relativePath)
        .map_err(map_err)
}

#[tauri::command]
fn clone_folder(projectRoot: String, relativePath: String) -> Result<ProjectSnapshot, String> {
    collection_ops::clone_folder(PathBuf::from(projectRoot).as_path(), &relativePath)
        .map_err(map_err)
}

#[tauri::command]
fn rename_item(
    projectRoot: String,
    relativePath: String,
    newName: String,
) -> Result<ProjectSnapshot, String> {
    collection_ops::rename_item(
        PathBuf::from(projectRoot).as_path(),
        &relativePath,
        &newName,
    )
    .map_err(map_err)
}

#[tauri::command]
fn delete_item(projectRoot: String, relativePath: String) -> Result<ProjectSnapshot, String> {
    collection_ops::delete_item(PathBuf::from(projectRoot).as_path(), &relativePath)
        .map_err(map_err)
}

#[tauri::command]
fn move_item(
    projectRoot: String,
    relativePath: String,
    destFolderRelative: String,
) -> Result<ProjectSnapshot, String> {
    collection_ops::move_item(
        PathBuf::from(projectRoot).as_path(),
        &relativePath,
        &destFolderRelative,
    )
    .map_err(map_err)
}

#[tauri::command]
fn interpolate_texts(
    state: State<'_, AppState>,
    projectRoot: String,
    environmentPath: Option<String>,
    texts: Vec<String>,
) -> Result<Vec<String>, String> {
    use crate::interpolate::{contains_vault_refs, interpolate, resolve_env_map};
    use std::collections::HashMap;
    use std::path::Path;

    let root = PathBuf::from(&projectRoot);
    let mut vars: HashMap<String, String> = HashMap::new();
    let mut vault: Option<VaultStore> = None;

    let env = if let Some(env_path) = &environmentPath {
        let resolved = {
            let candidate = Path::new(env_path);
            if candidate.is_absolute() {
                candidate.to_path_buf()
            } else {
                root.join(candidate)
            }
        };
        Some(project::read_environment_file(&resolved).map_err(map_err)?)
    } else {
        None
    };

    let env_needs_vault = env
        .as_ref()
        .map(|e| e.vars.values().any(|v| v.secret_ref().is_some()))
        .unwrap_or(false);
    let texts_need_vault = texts.iter().any(|t| contains_vault_refs(t));
    if env_needs_vault || texts_need_vault {
        let password = state
            .vaults
            .lock()
            .map_err(map_err)?
            .get(&projectRoot)
            .map(|(_, p)| p.clone())
            .ok_or_else(|| "vault is locked; unlock to interpolate secrets".to_string())?;
        let vault_path = vault_store::vault_path_for_project(&root).map_err(map_err)?;
        vault = Some(VaultStore::unlock(&vault_path, &password).map_err(map_err)?);
    }

    if let Some(env) = &env {
        vars = resolve_env_map(env, vault.as_ref()).map_err(map_err)?;
    }

    texts
        .iter()
        .map(|t| interpolate(t, &vars, vault.as_ref()).map_err(map_err))
        .collect()
}

#[tauri::command]
fn git_info(path: String) -> Result<GitInfo, String> {
    use std::process::Command;
    let root = PathBuf::from(&path);
    let output = Command::new("git")
        .args(["rev-parse", "--is-inside-work-tree"])
        .current_dir(&root)
        .output();
    let Ok(out) = output else {
        return Ok(GitInfo {
            is_repo: false,
            branch: None,
            dirty: false,
            root: None,
        });
    };
    if !out.status.success() {
        return Ok(GitInfo {
            is_repo: false,
            branch: None,
            dirty: false,
            root: None,
        });
    }

    let branch = Command::new("git")
        .args(["rev-parse", "--abbrev-ref", "HEAD"])
        .current_dir(&root)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty());

    let dirty = Command::new("git")
        .args(["status", "--porcelain"])
        .current_dir(&root)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| !String::from_utf8_lossy(&o.stdout).trim().is_empty())
        .unwrap_or(false);

    let git_root = Command::new("git")
        .args(["rev-parse", "--show-toplevel"])
        .current_dir(&root)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string());

    Ok(GitInfo {
        is_repo: true,
        branch,
        dirty,
        root: git_root,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(AppState {
            vaults: Mutex::new(std::collections::HashMap::new()),
        })
        .setup(|app| {
            use tauri::Manager;
            if let Some(window) = app.get_webview_window("main") {
                let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/icon.png"))?;
                let _ = window.set_icon(icon);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            open_project,
            init_project,
            init_workspace,
            get_folder_auth,
            set_folder_auth,
            save_request,
            save_environment,
            send_request,
            vault_status,
            vault_create,
            vault_unlock,
            vault_lock,
            vault_set_secret,
            vault_delete_secret,
            read_environment,
            export_to_bruno,
            git_info,
            create_folder,
            create_request,
            clone_request,
            clone_folder,
            rename_item,
            delete_item,
            move_item,
            interpolate_texts,
        ])
        .run(tauri::generate_context!())
        .expect("error while running loris");
}
