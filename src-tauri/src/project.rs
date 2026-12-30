use crate::bruno;
use crate::models::{
    CollectionNode, EnvValue, EnvVarView, EnvironmentFile, EnvironmentSummary, ProjectMeta,
    ProjectSnapshot, RequestFile, SaveEnvironmentInput, SaveRequestInput,
};
use crate::vault_store;
use std::fs;
use std::path::{Path, PathBuf};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum ProjectError {
    #[error("not a loris workspace/collection (missing workspace.yml, opencollection.yml, or loris.yaml): {0}")]
    NotAProject(String),
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
    #[error("yaml error: {0}")]
    Yaml(String),
    #[error("path error: {0}")]
    Path(String),
    #[error("refusing to save: content appears to contain a vault secret value")]
    SecretLeak,
}

pub fn open_project(root: &Path) -> Result<ProjectSnapshot, ProjectError> {
    if crate::workspace::is_workspace(root) {
        return crate::workspace::open_workspace(root);
    }

    if bruno::is_bruno_collection(root) {
        let (meta, environments, collections) = bruno::open_collection(root)?;
        return Ok(ProjectSnapshot {
            root: root.display().to_string(),
            meta,
            format: "bruno".into(),
            environments,
            collections,
        });
    }

    let meta_path = root.join("loris.yaml");
    if !meta_path.exists() {
        return Err(ProjectError::NotAProject(root.display().to_string()));
    }
    let meta: ProjectMeta = read_yaml(&meta_path)?;
    let environments = load_loris_environments(root)?;
    let collections = load_loris_collections(root)?;
    Ok(ProjectSnapshot {
        root: root.display().to_string(),
        meta,
        format: "loris".into(),
        environments,
        collections,
    })
}

pub fn init_project(root: &Path, name: &str) -> Result<ProjectSnapshot, ProjectError> {
    // New projects use Bruno OpenCollection YAML (git-native, Bruno-compatible).
    bruno::init_collection(root, name)?;
    open_project(root)
}

pub fn export_to_bruno(root: &Path) -> Result<ProjectSnapshot, ProjectError> {
    let snapshot = open_project(root)?;
    if snapshot.format == "bruno" {
        return Ok(snapshot);
    }

    // Convert loris layout → OpenCollection in-place (writes opencollection.yml + .yml requests).
    let oc_path = root.join("opencollection.yml");
    if !oc_path.exists() {
        let oc = bruno::OpenCollectionRoot {
            opencollection: "1.0.0".into(),
            info: bruno::OpenCollectionInfo {
                name: snapshot.meta.name.clone(),
                version: Some(snapshot.meta.version.clone()),
            },
            bundling: None,
        };
        write_yaml(&oc_path, &oc)?;
    }

    // Export environments
    for env in &snapshot.environments {
        let abs = root.join(&env.path);
        let mut vars = std::collections::HashMap::new();
        for (k, v) in &env.vars {
            if v.kind == "secret" {
                vars.insert(
                    k.clone(),
                    EnvValue::Secret {
                        secret: v.secret_ref.clone().unwrap_or_else(|| k.clone()),
                    },
                );
            } else {
                vars.insert(
                    k.clone(),
                    EnvValue::Plain(v.value.clone().unwrap_or_default()),
                );
            }
        }
        let stem = Path::new(&env.path)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("env");
        let out = root.join("environments").join(format!("{stem}.yml"));
        bruno::save_environment(&out, &env.name, &vars)?;
        let _ = abs; // original may be .yaml
    }

    // Export requests from collections/ tree into OpenCollection-style paths (keep relative structure under collections → flatten under root folders)
    fn walk_export(
        root: &Path,
        nodes: &[CollectionNode],
        seq: &mut u32,
    ) -> Result<(), ProjectError> {
        for node in nodes {
            if node.kind == "folder" {
                let bruno_rel = node
                    .path
                    .strip_prefix("collections/")
                    .unwrap_or(&node.path);
                fs::create_dir_all(root.join(bruno_rel))?;
                walk_export(root, &node.children, seq)?;
            } else if let Some(req) = &node.request {
                *seq += 1;
                let bruno_rel = node
                    .path
                    .strip_prefix("collections/")
                    .unwrap_or(&node.path);
                let mut out = PathBuf::from(bruno_rel);
                out.set_extension("yml");
                bruno::save_request(&root.join(&out), req, Some(*seq))?;
            }
        }
        Ok(())
    }

    let mut seq = 0u32;
    walk_export(root, &snapshot.collections, &mut seq)?;
    open_project(root)
}

fn load_loris_environments(root: &Path) -> Result<Vec<EnvironmentSummary>, ProjectError> {
    let dir = root.join("environments");
    if !dir.exists() {
        return Ok(vec![]);
    }
    let mut envs = Vec::new();
    let mut entries: Vec<_> = fs::read_dir(&dir)?.filter_map(|e| e.ok()).collect();
    entries.sort_by_key(|e| {
        let path = e.path();
        let stem = path
            .file_stem()
            .map(|s| s.to_os_string())
            .unwrap_or_default();
        let ext = path
            .extension()
            .and_then(|x| x.to_str())
            .unwrap_or("")
            .to_string();
        let rank = if ext == "yml" { 0 } else { 1 };
        (stem, rank, e.file_name())
    });

    let mut seen_stems = std::collections::HashSet::new();
    let mut seen_names = std::collections::HashSet::new();

    for entry in entries {
        let path = entry.path();
        if !is_yaml(&path) {
            continue;
        }
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if !stem.is_empty() && !seen_stems.insert(stem) {
            continue;
        }
        let env: EnvironmentFile = read_yaml(&path)?;
        let key = env.name.to_ascii_lowercase();
        if !seen_names.insert(key) {
            continue;
        }
        let mut vars = std::collections::HashMap::new();
        for (k, v) in env.vars {
            let view = match v {
                EnvValue::Plain(value) => EnvVarView {
                    kind: "plain".into(),
                    value: Some(value),
                    secret_ref: None,
                },
                EnvValue::Secret { secret } => EnvVarView {
                    kind: "secret".into(),
                    value: None,
                    secret_ref: Some(secret),
                },
            };
            vars.insert(k, view);
        }
        envs.push(EnvironmentSummary {
            name: env.name,
            path: relative_path(root, &path)?,
            vars,
        });
    }
    Ok(envs)
}

fn load_loris_collections(root: &Path) -> Result<Vec<CollectionNode>, ProjectError> {
    let dir = root.join("collections");
    if !dir.exists() {
        return Ok(vec![]);
    }
    build_loris_tree(&dir, root)
}

fn build_loris_tree(dir: &Path, project_root: &Path) -> Result<Vec<CollectionNode>, ProjectError> {
    let mut children = Vec::new();
    let mut entries: Vec<_> = fs::read_dir(dir)?.filter_map(|e| e.ok()).collect();
    entries.sort_by_key(|e| e.file_name());

    for entry in entries {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let rel = relative_path(project_root, &path)?;

        if path.is_dir() {
            let nested = build_loris_tree(&path, project_root)?;
            let folder_auth = crate::auth::load_folder_auth(project_root, &rel);
            children.push(CollectionNode {
                name,
                path: rel,
                kind: "folder".into(),
                request: None,
                auth: Some(folder_auth),
                children: nested,
            });
        } else if is_yaml(&path) {
            let request: RequestFile = read_yaml(&path)?;
            children.push(CollectionNode {
                name: request.name.clone(),
                path: rel,
                kind: "request".into(),
                request: Some(request),
                auth: None,
                children: vec![],
            });
        }
    }
    Ok(children)
}

pub fn save_request(input: SaveRequestInput) -> Result<(), ProjectError> {
    let root = PathBuf::from(&input.project_root);
    let path = root.join(&input.relative_path);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }

    if bruno::is_bruno_collection(&root) || bruno::request_path_is_bruno(&path) {
        // Preserve seq if file already exists
        let seq = fs::read_to_string(&path).ok().and_then(|text| {
            serde_yaml::from_str::<bruno::BrunoRequestFile>(&text)
                .ok()
                .and_then(|b| b.info.seq)
        });
        return bruno::save_request(&path, &input.request, seq);
    }

    write_yaml(&path, &input.request)?;
    Ok(())
}

pub fn save_environment(input: SaveEnvironmentInput) -> Result<(), ProjectError> {
    let root = PathBuf::from(&input.project_root);
    let path = root.join(&input.relative_path);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }

    if bruno::is_bruno_collection(&root) {
        return bruno::save_environment(&path, &input.environment.name, &input.environment.vars);
    }

    write_yaml(&path, &input.environment)?;
    Ok(())
}

pub fn read_environment_file(path: &Path) -> Result<EnvironmentFile, ProjectError> {
    // Bruno OpenCollection env
    if let Ok(bruno_env) = read_yaml::<bruno::BrunoEnvironmentFile>(path) {
        if !bruno_env.variables.is_empty() || path.extension().and_then(|e| e.to_str()) == Some("yml")
        {
            let mut vars = std::collections::HashMap::new();
            for var in bruno_env.variables {
                if !var.enabled {
                    continue;
                }
                if var.secret {
                    let secret_ref = var
                        .value
                        .strip_prefix("vault:")
                        .unwrap_or(&var.name)
                        .to_string();
                    vars.insert(var.name, EnvValue::Secret { secret: secret_ref });
                } else {
                    vars.insert(var.name, EnvValue::Plain(var.value));
                }
            }
            return Ok(EnvironmentFile {
                name: if bruno_env.name.is_empty() {
                    path.file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or("env")
                        .to_string()
                } else {
                    bruno_env.name
                },
                vars,
            });
        }
    }
    read_yaml(path)
}

pub fn ensure_not_secret_leak(
    content: &str,
    project_root: &Path,
    password: Option<&str>,
) -> Result<(), ProjectError> {
    if !vault_store::vault_exists(project_root) {
        return Ok(());
    }
    let Some(password) = password else {
        return Ok(());
    };
    let path = vault_store::vault_path_for_project(project_root)
        .map_err(|e| ProjectError::Path(e.to_string()))?;
    if let Ok(store) = vault_store::VaultStore::unlock(&path, password) {
        if crate::interpolate::looks_like_secret_leak(content, &store.secret_values()).is_some() {
            return Err(ProjectError::SecretLeak);
        }
    }
    Ok(())
}

fn is_yaml(path: &Path) -> bool {
    matches!(
        path.extension().and_then(|e| e.to_str()),
        Some("yaml") | Some("yml")
    )
}

fn relative_path(root: &Path, path: &Path) -> Result<String, ProjectError> {
    path.strip_prefix(root)
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .map_err(|_| ProjectError::Path(path.display().to_string()))
}

fn read_yaml<T: serde::de::DeserializeOwned>(path: &Path) -> Result<T, ProjectError> {
    let text = fs::read_to_string(path)?;
    serde_yaml::from_str(&text).map_err(|e| ProjectError::Yaml(format!("{}: {e}", path.display())))
}

fn write_yaml<T: serde::Serialize>(path: &Path, value: &T) -> Result<(), ProjectError> {
    let text = serde_yaml::to_string(value).map_err(|e| ProjectError::Yaml(e.to_string()))?;
    fs::write(path, text)?;
    Ok(())
}
