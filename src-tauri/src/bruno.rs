//! Bruno OpenCollection YAML (.yml) compatibility.
//! Spec: https://docs.usebruno.com/opencollection-yaml/overview

use crate::auth::{parse_bruno_auth, to_bruno_auth};
use crate::models::{
    CollectionNode, EnvValue, EnvVarView, EnvironmentSummary, KeyValue, ProjectMeta, RequestBody,
    RequestFile,
};
use crate::project::{self, ProjectError};
use serde::{Deserialize, Serialize};
use serde_yaml::Value as YamlValue;
use std::collections::HashMap;
use std::fs;
use std::path::Path;

const SKIP_NAMES: &[&str] = &[
    "opencollection.yml",
    "opencollection.yaml",
    "bruno.json",
    "collection.bru",
    "folder.yml",
    "folder.yaml",
    "folder.bru",
    "loris.yaml",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpenCollectionRoot {
    #[serde(default = "default_oc_version")]
    pub opencollection: String,
    pub info: OpenCollectionInfo,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bundling: Option<YamlValue>,
}

fn default_oc_version() -> String {
    "1.0.0".into()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpenCollectionInfo {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BrunoRequestFile {
    pub info: BrunoInfo,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub http: Option<BrunoHttp>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub settings: Option<BrunoSettings>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub runtime: Option<YamlValue>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub docs: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BrunoInfo {
    pub name: String,
    #[serde(default = "default_http_type")]
    pub r#type: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seq: Option<u32>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tags: Vec<String>,
}

fn default_http_type() -> String {
    "http".into()
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct BrunoHttp {
    #[serde(default)]
    pub method: String,
    #[serde(default)]
    pub url: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub headers: Vec<BrunoNamedValue>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub params: Option<BrunoParams>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub body: Option<BrunoBody>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub auth: Option<BrunoAuth>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BrunoNamedValue {
    pub name: String,
    #[serde(default)]
    pub value: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub r#type: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub disabled: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum BrunoParams {
    List(Vec<BrunoNamedValue>),
    Grouped {
        #[serde(default)]
        query: Vec<BrunoNamedValue>,
        #[serde(default)]
        path: Vec<BrunoNamedValue>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BrunoBody {
    #[serde(default = "default_json_type")]
    pub r#type: String,
    #[serde(default)]
    pub data: BrunoBodyData,
}

fn default_json_type() -> String {
    "json".into()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum BrunoBodyData {
    Text(String),
    Form(Vec<BrunoNamedValue>),
    Other(YamlValue),
}

impl Default for BrunoBodyData {
    fn default() -> Self {
        BrunoBodyData::Text(String::new())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum BrunoAuth {
    Inherit(String),
    Typed(HashMap<String, YamlValue>),
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct BrunoSettings {
    #[serde(default, rename = "encodeUrl", alias = "encodeUrl")]
    pub encode_url: Option<bool>,
    #[serde(default)]
    pub timeout: Option<u64>,
    #[serde(default, rename = "followRedirects", alias = "followRedirects")]
    pub follow_redirects: Option<bool>,
    #[serde(default, rename = "maxRedirects", alias = "maxRedirects")]
    pub max_redirects: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BrunoEnvironmentFile {
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub variables: Vec<BrunoEnvVariable>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BrunoEnvVariable {
    pub name: String,
    #[serde(default)]
    pub value: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub secret: bool,
}

fn default_true() -> bool {
    true
}

pub fn is_bruno_collection(root: &Path) -> bool {
    root.join("opencollection.yml").exists()
        || root.join("opencollection.yaml").exists()
        || root.join("bruno.json").exists()
}

pub fn open_collection(root: &Path) -> Result<(ProjectMeta, Vec<EnvironmentSummary>, Vec<CollectionNode>), ProjectError> {
    let meta = load_meta(root)?;
    let environments = load_environments(root)?;
    let collections = load_request_tree(root, root)?;
    Ok((meta, environments, collections))
}

pub fn init_collection(root: &Path, name: &str) -> Result<(), ProjectError> {
    fs::create_dir_all(root)?;
    fs::create_dir_all(root.join("environments"))?;

    let oc = OpenCollectionRoot {
        opencollection: "1.0.0".into(),
        info: OpenCollectionInfo {
            name: name.to_string(),
            version: Some("1.0.0".into()),
        },
        bundling: None,
    };
    write_yaml(&root.join("opencollection.yml"), &oc)?;

    let env = BrunoEnvironmentFile {
        name: "local".into(),
        variables: vec![BrunoEnvVariable {
            name: "base_url".into(),
            value: "https://httpbin.org".into(),
            enabled: true,
            secret: false,
        }],
    };
    write_yaml(&root.join("environments").join("local.yml"), &env)?;

    let sample = BrunoRequestFile {
        info: BrunoInfo {
            name: "Get IP".into(),
            r#type: "http".into(),
            seq: Some(1),
            tags: vec![],
        },
        http: Some(BrunoHttp {
            method: "GET".into(),
            url: "{{base_url}}/ip".into(),
            headers: vec![BrunoNamedValue {
                name: "Accept".into(),
                value: "application/json".into(),
                r#type: None,
                disabled: None,
                description: None,
            }],
            params: None,
            body: None,
            auth: Some(BrunoAuth::Inherit("inherit".into())),
        }),
        settings: Some(BrunoSettings {
            encode_url: Some(true),
            timeout: Some(0),
            follow_redirects: Some(true),
            max_redirects: Some(5),
        }),
        runtime: None,
        docs: None,
    };
    write_yaml(&root.join("get-ip.yml"), &sample)?;

    let gitignore = root.join(".gitignore");
    if !gitignore.exists() {
        fs::write(
            &gitignore,
            ".env\n.env.*\nnode_modules/\n.loris/\n",
        )?;
    }
    Ok(())
}

pub fn save_request(path: &Path, request: &RequestFile, seq: Option<u32>) -> Result<(), ProjectError> {
    let bruno = to_bruno_request(request, seq);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    write_yaml(path, &bruno)
}

pub fn save_environment(path: &Path, name: &str, vars: &HashMap<String, EnvValue>) -> Result<(), ProjectError> {
    let mut variables = Vec::new();
    let mut keys: Vec<_> = vars.keys().cloned().collect();
    keys.sort();
    for key in keys {
        match &vars[&key] {
            EnvValue::Plain(value) => variables.push(BrunoEnvVariable {
                name: key,
                value: value.clone(),
                enabled: true,
                secret: false,
            }),
            EnvValue::Secret { secret } => variables.push(BrunoEnvVariable {
                name: key,
                // Persist vault ref as a placeholder value; secret flag marks it.
                value: format!("vault:{secret}"),
                enabled: true,
                secret: true,
            }),
        }
    }
    let env = BrunoEnvironmentFile {
        name: name.to_string(),
        variables,
    };
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    write_yaml(path, &env)
}

fn load_meta(root: &Path) -> Result<ProjectMeta, ProjectError> {
    let yml = root.join("opencollection.yml");
    let yaml = root.join("opencollection.yaml");
    let path = if yml.exists() {
        yml
    } else if yaml.exists() {
        yaml
    } else if root.join("bruno.json").exists() {
        let text = fs::read_to_string(root.join("bruno.json"))?;
        let v: serde_json::Value =
            serde_json::from_str(&text).map_err(|e| ProjectError::Yaml(e.to_string()))?;
        return Ok(ProjectMeta {
            name: v
                .get("name")
                .and_then(|n| n.as_str())
                .unwrap_or("bruno-collection")
                .to_string(),
            version: v
                .get("version")
                .and_then(|n| n.as_str())
                .unwrap_or("1")
                .to_string(),
        });
    } else {
        return Err(ProjectError::NotAProject(root.display().to_string()));
    };

    let oc: OpenCollectionRoot = read_yaml(&path)?;
    Ok(ProjectMeta {
        name: oc.info.name,
        version: oc.info.version.unwrap_or_else(|| oc.opencollection),
    })
}

pub fn load_environments_public(root: &Path) -> Result<Vec<EnvironmentSummary>, ProjectError> {
    load_environments(root)
}

pub fn load_request_tree_public(dir: &Path, root: &Path) -> Result<Vec<CollectionNode>, ProjectError> {
    load_request_tree(dir, root)
}

fn load_environments(root: &Path) -> Result<Vec<EnvironmentSummary>, ProjectError> {
    let dir = root.join("environments");
    if !dir.exists() {
        return Ok(vec![]);
    }
    let mut envs = Vec::new();
    let mut entries: Vec<_> = fs::read_dir(&dir)?.filter_map(|e| e.ok()).collect();
    // Prefer .yml over .yaml when both exist for the same stem.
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
        if !is_yaml_file(&path) {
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

        let summary = if let Ok(bruno_env) = read_yaml::<BrunoEnvironmentFile>(&path) {
            if bruno_env.variables.is_empty() && bruno_env.name.is_empty() {
                None
            } else {
                let mut vars = HashMap::new();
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
                        vars.insert(
                            var.name,
                            EnvVarView {
                                kind: "secret".into(),
                                value: None,
                                secret_ref: Some(secret_ref),
                            },
                        );
                    } else {
                        vars.insert(
                            var.name,
                            EnvVarView {
                                kind: "plain".into(),
                                value: Some(var.value),
                                secret_ref: None,
                            },
                        );
                    }
                }
                let name = if bruno_env.name.is_empty() {
                    path.file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or("env")
                        .to_string()
                } else {
                    bruno_env.name
                };
                Some(EnvironmentSummary {
                    name,
                    path: relative_path(root, &path)?,
                    vars,
                })
            }
        } else if let Ok(env) = project::read_environment_file(&path) {
            let mut vars = HashMap::new();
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
            Some(EnvironmentSummary {
                name: env.name,
                path: relative_path(root, &path)?,
                vars,
            })
        } else {
            None
        };

        if let Some(summary) = summary {
            let key = summary.name.to_ascii_lowercase();
            if !seen_names.insert(key) {
                continue;
            }
            envs.push(summary);
        }
    }
    Ok(envs)
}

fn load_request_tree(dir: &Path, root: &Path) -> Result<Vec<CollectionNode>, ProjectError> {
    let mut children = Vec::new();
    let mut entries: Vec<_> = fs::read_dir(dir)?.filter_map(|e| e.ok()).collect();
    entries.sort_by_key(|e| e.file_name());

    let mut folders = Vec::new();
    let mut requests = Vec::new();

    for entry in entries {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        if path.is_dir() {
            if name.eq_ignore_ascii_case("environments") {
                continue;
            }
            folders.push(path);
            continue;
        }
        if !is_yaml_file(&path) {
            continue;
        }
        if SKIP_NAMES.iter().any(|s| name.eq_ignore_ascii_case(s)) {
            continue;
        }
        requests.push(path);
    }

    // Folders first (Bruno UI style), then requests sorted by seq then name.
    for path in folders {
        let folder_name = path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("folder")
            .to_string();
        let nested = load_request_tree(&path, root)?;
        if nested.is_empty() {
            // Still show empty folders that have folder.yml
            let folder_meta = path.join("folder.yml");
            let folder_meta_yaml = path.join("folder.yaml");
            if !folder_meta.exists() && !folder_meta_yaml.exists() {
                continue;
            }
        }
        let folder_auth = crate::auth::load_folder_auth(root, &relative_path(root, &path)?);
        children.push(CollectionNode {
            name: folder_name,
            path: relative_path(root, &path)?,
            kind: "folder".into(),
            request: None,
            auth: Some(folder_auth),
            children: nested,
        });
    }

    let mut request_nodes = Vec::new();
    for path in requests {
        match read_yaml::<BrunoRequestFile>(&path) {
            Ok(bruno) => {
                if bruno.info.r#type == "folder" {
                    continue;
                }
                let Some(http) = &bruno.http else {
                    continue;
                };
                if http.method.is_empty() && http.url.is_empty() {
                    continue;
                }
                let seq = bruno.info.seq.unwrap_or(u32::MAX);
                let request = from_bruno_request(&bruno);
                request_nodes.push((
                    seq,
                    CollectionNode {
                        name: request.name.clone(),
                        path: relative_path(root, &path)?,
                        kind: "request".into(),
                        request: Some(request),
                        auth: None,
                        children: vec![],
                    },
                ));
            }
            Err(_) => {
                // Try legacy loris RequestFile
                if let Ok(request) = read_yaml::<RequestFile>(&path) {
                    request_nodes.push((
                        u32::MAX,
                        CollectionNode {
                            name: request.name.clone(),
                            path: relative_path(root, &path)?,
                            kind: "request".into(),
                            request: Some(request),
                            auth: None,
                            children: vec![],
                        },
                    ));
                }
            }
        }
    }
    request_nodes.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.name.cmp(&b.1.name)));
    children.extend(request_nodes.into_iter().map(|(_, n)| n));
    Ok(children)
}

fn from_bruno_request(bruno: &BrunoRequestFile) -> RequestFile {
    let http = bruno.http.clone().unwrap_or_default();
    let headers: Vec<KeyValue> = http
        .headers
        .iter()
        .map(|h| KeyValue {
            key: h.name.clone(),
            value: h.value.clone(),
            enabled: !h.disabled.unwrap_or(false),
        })
        .collect();

    let query = match &http.params {
        Some(BrunoParams::List(items)) => items
            .iter()
            .filter(|p| p.r#type.as_deref().unwrap_or("query") == "query")
            .map(|p| KeyValue {
                key: p.name.clone(),
                value: p.value.clone(),
                enabled: !p.disabled.unwrap_or(false),
            })
            .collect(),
        Some(BrunoParams::Grouped { query, .. }) => query
            .iter()
            .map(|p| KeyValue {
                key: p.name.clone(),
                value: p.value.clone(),
                enabled: !p.disabled.unwrap_or(false),
            })
            .collect(),
        None => vec![],
    };

    // Apply path params into URL placeholders :id
    let mut url = http.url;
    if let Some(BrunoParams::List(items)) = &http.params {
        for p in items.iter().filter(|p| p.r#type.as_deref() == Some("path")) {
            url = url.replace(&format!(":{}", p.name), &p.value);
            url = url.replace(&format!("{{{{{}}}}}", p.name), &p.value);
        }
    } else if let Some(BrunoParams::Grouped { path, .. }) = &http.params {
        for p in path {
            url = url.replace(&format!(":{}", p.name), &p.value);
        }
    }

    let body = match &http.body {
        Some(b) => {
            let content = match &b.data {
                BrunoBodyData::Text(s) => s.clone(),
                BrunoBodyData::Form(items) => items
                    .iter()
                    .map(|i| format!("{}={}", i.name, i.value))
                    .collect::<Vec<_>>()
                    .join("\n"),
                BrunoBodyData::Other(v) => serde_yaml::to_string(v).unwrap_or_default(),
            };
            let ty = match b.r#type.as_str() {
                "form-urlencoded" | "multipart-form" => "form",
                "text" | "xml" => "raw",
                other => other,
            };
            RequestBody {
                r#type: ty.into(),
                content,
            }
        }
        None => RequestBody::default(),
    };

    let auth = parse_bruno_auth(&http.auth);

    RequestFile {
        name: bruno.info.name.clone(),
        method: http.method.to_uppercase(),
        url,
        headers,
        query,
        body,
        auth,
    }
}

fn to_bruno_request(request: &RequestFile, seq: Option<u32>) -> BrunoRequestFile {
    let headers = request
        .headers
        .iter()
        .filter(|h| !h.key.is_empty())
        .map(|h| BrunoNamedValue {
            name: h.key.clone(),
            value: h.value.clone(),
            r#type: None,
            disabled: if h.enabled { None } else { Some(true) },
            description: None,
        })
        .collect();

    let params = if request.query.is_empty() {
        None
    } else {
        Some(BrunoParams::List(
            request
                .query
                .iter()
                .filter(|q| !q.key.is_empty())
                .map(|q| BrunoNamedValue {
                    name: q.key.clone(),
                    value: q.value.clone(),
                    r#type: Some("query".into()),
                    disabled: if q.enabled { None } else { Some(true) },
                    description: None,
                })
                .collect(),
        ))
    };

    let body = match request.body.r#type.as_str() {
        "none" | "" => None,
        "form" => {
            let items: Vec<BrunoNamedValue> = request
                .body
                .content
                .lines()
                .filter_map(|line| {
                    let line = line.trim();
                    if line.is_empty() {
                        return None;
                    }
                    let (k, v) = line.split_once('=')?;
                    Some(BrunoNamedValue {
                        name: k.to_string(),
                        value: v.to_string(),
                        r#type: None,
                        disabled: None,
                        description: None,
                    })
                })
                .collect();
            Some(BrunoBody {
                r#type: "form-urlencoded".into(),
                data: BrunoBodyData::Form(items),
            })
        }
        "raw" => Some(BrunoBody {
            r#type: "text".into(),
            data: BrunoBodyData::Text(request.body.content.clone()),
        }),
        other => Some(BrunoBody {
            r#type: other.into(),
            data: BrunoBodyData::Text(request.body.content.clone()),
        }),
    };

    BrunoRequestFile {
        info: BrunoInfo {
            name: request.name.clone(),
            r#type: "http".into(),
            seq,
            tags: vec![],
        },
        http: Some(BrunoHttp {
            method: request.method.to_uppercase(),
            url: request.url.clone(),
            headers,
            params,
            body,
            auth: Some(to_bruno_auth(&request.auth)),
        }),
        settings: Some(BrunoSettings {
            encode_url: Some(true),
            timeout: Some(0),
            follow_redirects: Some(true),
            max_redirects: Some(5),
        }),
        runtime: None,
        docs: None,
    }
}

fn is_yaml_file(path: &Path) -> bool {
    matches!(
        path.extension().and_then(|e| e.to_str()),
        Some("yml") | Some("yaml")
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

pub fn request_path_is_bruno(path: &Path) -> bool {
    // Heuristic: .yml under a Bruno collection, or file parses as BrunoRequestFile with info+http
    matches!(
        path.extension().and_then(|e| e.to_str()),
        Some("yml") | Some("yaml")
    )
}

