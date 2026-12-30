//! Bruno-style workspaces: a folder with `workspace.yml` grouping collections + shared envs.
//!
//! ```text
//! my-workspace/
//!   workspace.yml
//!   collections/
//!     demo/
//!       opencollection.yml
//!       ...
//!   environments/
//!     local.yml
//! ```

use crate::bruno;
use crate::models::{CollectionNode, ProjectMeta, ProjectSnapshot};
use crate::project::{self, ProjectError};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkspaceFile {
    #[serde(default = "default_oc")]
    pub opencollection: String,
    pub info: WorkspaceInfo,
    #[serde(default)]
    pub collections: Vec<WorkspaceCollectionRef>,
}

fn default_oc() -> String {
    "1.0.0".into()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkspaceInfo {
    pub name: String,
    #[serde(default, rename = "type")]
    pub r#type: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkspaceCollectionRef {
    pub name: String,
    pub path: String,
}

pub fn is_workspace(root: &Path) -> bool {
    root.join("workspace.yml").exists() || root.join("workspace.yaml").exists()
}

fn workspace_meta_path(root: &Path) -> PathBuf {
    let yml = root.join("workspace.yml");
    if yml.exists() {
        yml
    } else {
        root.join("workspace.yaml")
    }
}

fn read_yaml<T: for<'de> Deserialize<'de>>(path: &Path) -> Result<T, ProjectError> {
    let text = fs::read_to_string(path)?;
    serde_yaml::from_str(&text).map_err(|e| ProjectError::Yaml(e.to_string()))
}

fn write_yaml<T: Serialize>(path: &Path, value: &T) -> Result<(), ProjectError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let text = serde_yaml::to_string(value).map_err(|e| ProjectError::Yaml(e.to_string()))?;
    fs::write(path, text)?;
    Ok(())
}

fn prefix_paths(nodes: Vec<CollectionNode>, prefix: &str) -> Vec<CollectionNode> {
    nodes
        .into_iter()
        .map(|n| CollectionNode {
            name: n.name,
            path: if prefix.is_empty() {
                n.path
            } else if n.path.is_empty() {
                prefix.to_string()
            } else {
                format!("{prefix}/{}", n.path.replace('\\', "/"))
            },
            kind: n.kind,
            request: n.request,
            auth: n.auth,
            children: prefix_paths(n.children, prefix),
        })
        .collect()
}

pub fn open_workspace(root: &Path) -> Result<ProjectSnapshot, ProjectError> {
    let meta_path = workspace_meta_path(root);
    if !meta_path.exists() {
        return Err(ProjectError::NotAProject(root.display().to_string()));
    }
    let file: WorkspaceFile = read_yaml(&meta_path)?;
    let meta = ProjectMeta {
        name: file.info.name.clone(),
        version: file
            .info
            .version
            .clone()
            .unwrap_or_else(|| file.opencollection.clone()),
    };

    // Workspace-level environments (shared across collections).
    let environments = bruno::load_environments_public(root)?;

    let mut collections = Vec::new();
    for entry in &file.collections {
        let rel = entry.path.replace('\\', "/");
        let coll_root = root.join(&rel);
        if !coll_root.exists() {
            continue;
        }
        let tree = if bruno::is_bruno_collection(&coll_root) {
            let (_, _, nodes) = bruno::open_collection(&coll_root)?;
            // open_collection paths are relative to collection root — rewrite to workspace-relative.
            // But open_collection uses collection root as path base; paths won't include prefix.
            // Re-load tree with workspace as path root via prefix.
            prefix_paths(nodes, &rel)
        } else if coll_root.join("loris.yaml").exists() {
            let snap = project::open_project(&coll_root)?;
            prefix_paths(snap.collections, &rel)
        } else {
            // Plain folder of requests
            let nodes = bruno::load_request_tree_public(&coll_root, &coll_root)?;
            prefix_paths(nodes, &rel)
        };

        let folder_auth = crate::auth::load_folder_auth(root, &rel);
        collections.push(CollectionNode {
            name: entry.name.clone(),
            path: rel,
            kind: "folder".into(),
            request: None,
            auth: Some(folder_auth),
            children: tree,
        });
    }

    Ok(ProjectSnapshot {
        root: root.display().to_string(),
        meta,
        format: "workspace".into(),
        environments,
        collections,
    })
}

pub fn init_workspace(root: &Path, name: &str) -> Result<ProjectSnapshot, ProjectError> {
    fs::create_dir_all(root)?;
    fs::create_dir_all(root.join("collections"))?;
    fs::create_dir_all(root.join("environments"))?;

    let starter_name = "starter";
    let starter_rel = format!("collections/{starter_name}");
    let starter_root = root.join(&starter_rel);
    bruno::init_collection(&starter_root, starter_name)?;

    // Prefer workspace-level env; drop duplicate under starter if present is fine.
    let env = bruno::BrunoEnvironmentFile {
        name: "local".into(),
        variables: vec![bruno::BrunoEnvVariable {
            name: "base_url".into(),
            value: "https://httpbin.org".into(),
            enabled: true,
            secret: false,
        }],
    };
    write_yaml(&root.join("environments").join("local.yml"), &env)?;

    let ws = WorkspaceFile {
        opencollection: "1.0.0".into(),
        info: WorkspaceInfo {
            name: name.to_string(),
            r#type: "workspace".into(),
            version: Some("1.0.0".into()),
        },
        collections: vec![WorkspaceCollectionRef {
            name: starter_name.into(),
            path: starter_rel,
        }],
    };
    write_yaml(&root.join("workspace.yml"), &ws)?;

    let gitignore = root.join(".gitignore");
    if !gitignore.exists() {
        fs::write(
            &gitignore,
            ".env\n.env.*\nnode_modules/\n.loris/\n*.vault\n",
        )?;
    }

    open_workspace(root)
}
