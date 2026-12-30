use crate::bruno;
use crate::models::{KeyValue, ProjectSnapshot, RequestAuth, RequestBody, RequestFile};
use crate::project::{self, ProjectError};
use std::fs;
use std::path::{Path, PathBuf};

fn slugify(name: &str) -> String {
    let mut out = String::new();
    let mut prev_dash = false;
    for ch in name.trim().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
            prev_dash = false;
        } else if !prev_dash {
            out.push('-');
            prev_dash = true;
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() {
        "item".into()
    } else {
        trimmed
    }
}

fn unique_path(dir: &Path, base: &str, ext: &str) -> PathBuf {
    let mut candidate = dir.join(format!("{base}.{ext}"));
    if !candidate.exists() {
        return candidate;
    }
    for i in 2..1000 {
        candidate = dir.join(format!("{base}-{i}.{ext}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    dir.join(format!("{base}-{}.{}", uuid_like(), ext))
}

fn unique_dir(parent: &Path, base: &str) -> PathBuf {
    let mut candidate = parent.join(base);
    if !candidate.exists() {
        return candidate;
    }
    for i in 2..1000 {
        candidate = parent.join(format!("{base}-{i}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    parent.join(format!("{base}-{}", uuid_like()))
}

fn uuid_like() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis().to_string())
        .unwrap_or_else(|_| "x".into())
}

fn request_ext(root: &Path) -> &'static str {
    if bruno::is_bruno_collection(root) {
        "yml"
    } else {
        "yaml"
    }
}

fn resolve(root: &Path, relative: &str) -> PathBuf {
    if relative.is_empty() || relative == "." {
        root.to_path_buf()
    } else {
        root.join(relative)
    }
}

fn next_seq(dir: &Path) -> u32 {
    let Ok(entries) = fs::read_dir(dir) else {
        return 1;
    };
    let mut max = 0u32;
    for entry in entries.filter_map(|e| e.ok()) {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        if let Ok(text) = fs::read_to_string(&path) {
            if let Ok(bruno) = serde_yaml::from_str::<bruno::BrunoRequestFile>(&text) {
                max = max.max(bruno.info.seq.unwrap_or(0));
            }
        }
    }
    max.saturating_add(1)
}

pub fn create_folder(
    root: &Path,
    parent_relative: &str,
    name: &str,
) -> Result<ProjectSnapshot, ProjectError> {
    let parent = resolve(root, parent_relative);
    fs::create_dir_all(&parent)?;
    let dir = unique_dir(&parent, &slugify(name));
    fs::create_dir_all(&dir)?;
    if bruno::is_bruno_collection(root) {
        let folder = bruno::BrunoRequestFile {
            info: bruno::BrunoInfo {
                name: name.trim().to_string(),
                r#type: "folder".into(),
                seq: Some(1),
                tags: vec![],
            },
            http: None,
            settings: None,
            runtime: None,
            docs: None,
        };
        let text = serde_yaml::to_string(&folder).map_err(|e| ProjectError::Yaml(e.to_string()))?;
        fs::write(dir.join("folder.yml"), text)?;
    }
    project::open_project(root)
}

pub fn create_request(
    root: &Path,
    parent_relative: &str,
    name: &str,
    method: &str,
) -> Result<ProjectSnapshot, ProjectError> {
    let parent = resolve(root, parent_relative);
    fs::create_dir_all(&parent)?;
    let ext = request_ext(root);
    let path = unique_path(&parent, &slugify(name), ext);
    let method = method.trim().to_uppercase();
    let request = RequestFile {
        name: name.trim().to_string(),
        method: if method.is_empty() {
            "GET".into()
        } else {
            method
        },
        url: "{{base_url}}/".into(),
        headers: vec![KeyValue {
            key: "Accept".into(),
            value: "application/json".into(),
            enabled: true,
        }],
        query: vec![],
        body: RequestBody::default(),
        auth: RequestAuth {
            mode: "inherit".into(),
            ..RequestAuth::default()
        },
    };
    let seq = next_seq(&parent);
    if bruno::is_bruno_collection(root) || ext == "yml" {
        bruno::save_request(&path, &request, Some(seq))?;
    } else {
        let text = serde_yaml::to_string(&request).map_err(|e| ProjectError::Yaml(e.to_string()))?;
        fs::write(&path, text)?;
    }
    project::open_project(root)
}

pub fn clone_request(root: &Path, relative_path: &str) -> Result<ProjectSnapshot, ProjectError> {
    let src = root.join(relative_path);
    if !src.is_file() {
        return Err(ProjectError::Path(format!("not a request file: {relative_path}")));
    }
    let parent = src.parent().unwrap_or(root);
    let stem = src
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("request");
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or(request_ext(root));
    let dest = unique_path(parent, &format!("{stem}-copy"), ext);

    if let Ok(bruno_req) = serde_yaml::from_str::<bruno::BrunoRequestFile>(&fs::read_to_string(&src)?)
    {
        let mut cloned = bruno_req;
        cloned.info.name = format!("{} (copy)", cloned.info.name);
        cloned.info.seq = Some(next_seq(parent));
        let text = serde_yaml::to_string(&cloned).map_err(|e| ProjectError::Yaml(e.to_string()))?;
        fs::write(&dest, text)?;
    } else if let Ok(mut req) = serde_yaml::from_str::<RequestFile>(&fs::read_to_string(&src)?) {
        req.name = format!("{} (copy)", req.name);
        let text = serde_yaml::to_string(&req).map_err(|e| ProjectError::Yaml(e.to_string()))?;
        fs::write(&dest, text)?;
    } else {
        fs::copy(&src, &dest)?;
    }
    project::open_project(root)
}

pub fn rename_item(
    root: &Path,
    relative_path: &str,
    new_name: &str,
) -> Result<ProjectSnapshot, ProjectError> {
    let src = root.join(relative_path);
    let new_name = new_name.trim();
    if new_name.is_empty() {
        return Err(ProjectError::Path("name required".into()));
    }

    if src.is_dir() {
        // Update folder.yml display name if present; rename directory.
        let folder_meta = src.join("folder.yml");
        if folder_meta.exists() {
            if let Ok(mut meta) = serde_yaml::from_str::<bruno::BrunoRequestFile>(&fs::read_to_string(&folder_meta)?)
            {
                meta.info.name = new_name.to_string();
                let text =
                    serde_yaml::to_string(&meta).map_err(|e| ProjectError::Yaml(e.to_string()))?;
                fs::write(&folder_meta, text)?;
            }
        }
        let dest = src
            .parent()
            .unwrap_or(root)
            .join(slugify(new_name));
        if dest != src {
            if dest.exists() {
                return Err(ProjectError::Path(format!(
                    "target already exists: {}",
                    dest.display()
                )));
            }
            fs::rename(&src, &dest)?;
        }
        return project::open_project(root);
    }

    if !src.is_file() {
        return Err(ProjectError::Path(format!("missing: {relative_path}")));
    }

    // Update request name inside file, then rename file.
    if let Ok(mut bruno_req) =
        serde_yaml::from_str::<bruno::BrunoRequestFile>(&fs::read_to_string(&src)?)
    {
        bruno_req.info.name = new_name.to_string();
        let text =
            serde_yaml::to_string(&bruno_req).map_err(|e| ProjectError::Yaml(e.to_string()))?;
        fs::write(&src, text)?;
    } else if let Ok(mut req) = serde_yaml::from_str::<RequestFile>(&fs::read_to_string(&src)?) {
        req.name = new_name.to_string();
        let text = serde_yaml::to_string(&req).map_err(|e| ProjectError::Yaml(e.to_string()))?;
        fs::write(&src, text)?;
    }

    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or(request_ext(root));
    let dest = src
        .parent()
        .unwrap_or(root)
        .join(format!("{}.{}", slugify(new_name), ext));
    if dest != src {
        if dest.exists() {
            return Err(ProjectError::Path(format!(
                "target already exists: {}",
                dest.display()
            )));
        }
        fs::rename(&src, &dest)?;
    }
    project::open_project(root)
}

pub fn delete_item(root: &Path, relative_path: &str) -> Result<ProjectSnapshot, ProjectError> {
    let path = root.join(relative_path);
    if relative_path.is_empty() || relative_path == "." {
        return Err(ProjectError::Path("cannot delete collection root".into()));
    }
    if path.is_dir() {
        fs::remove_dir_all(&path)?;
    } else if path.is_file() {
        fs::remove_file(&path)?;
    } else {
        return Err(ProjectError::Path(format!("missing: {relative_path}")));
    }
    project::open_project(root)
}

pub fn move_item(
    root: &Path,
    relative_path: &str,
    dest_folder_relative: &str,
) -> Result<ProjectSnapshot, ProjectError> {
    let src = root.join(relative_path);
    let dest_dir = resolve(root, dest_folder_relative);
    if !src.exists() {
        return Err(ProjectError::Path(format!("missing: {relative_path}")));
    }
    fs::create_dir_all(&dest_dir)?;

    let file_name = src
        .file_name()
        .ok_or_else(|| ProjectError::Path("invalid path".into()))?;
    let mut dest = dest_dir.join(file_name);
    if dest == src {
        return project::open_project(root);
    }
    if dest.exists() {
        let stem = src
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("item");
        if src.is_dir() {
            dest = unique_dir(&dest_dir, stem);
        } else {
            let ext = src
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or(request_ext(root));
            dest = unique_path(&dest_dir, stem, ext);
        }
    }

    // Prevent moving a folder into itself
    if src.is_dir() {
        if dest.starts_with(&src) {
            return Err(ProjectError::Path(
                "cannot move a folder into itself".into(),
            ));
        }
    }

    fs::rename(&src, &dest)?;
    project::open_project(root)
}

pub fn clone_folder(root: &Path, relative_path: &str) -> Result<ProjectSnapshot, ProjectError> {
    let src = root.join(relative_path);
    if !src.is_dir() {
        return Err(ProjectError::Path(format!("not a folder: {relative_path}")));
    }
    let parent = src.parent().unwrap_or(root);
    let stem = src
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("folder");
    let dest = unique_dir(parent, &format!("{stem}-copy"));
    copy_dir_recursive(&src, &dest)?;
    project::open_project(root)
}

fn copy_dir_recursive(src: &Path, dest: &Path) -> Result<(), ProjectError> {
    fs::create_dir_all(dest)?;
    for entry in fs::read_dir(src)?.filter_map(|e| e.ok()) {
        let from = entry.path();
        let to = dest.join(entry.file_name());
        if from.is_dir() {
            copy_dir_recursive(&from, &to)?;
        } else {
            fs::copy(&from, &to)?;
        }
    }
    Ok(())
}
