//! Resolve Bruno-style inheritable auth and materialize headers/query params.

use crate::bruno::{self, BrunoAuth, BrunoRequestFile};
use crate::models::{KeyValue, RequestAuth};
use std::collections::HashMap;
use std::fs;
use std::path::Path;

pub fn parse_bruno_auth(auth: &Option<BrunoAuth>) -> RequestAuth {
    match auth {
        None => RequestAuth {
            mode: "none".into(),
            ..RequestAuth::default()
        },
        Some(BrunoAuth::Inherit(s)) if s.eq_ignore_ascii_case("inherit") => RequestAuth {
            mode: "inherit".into(),
            ..RequestAuth::default()
        },
        Some(BrunoAuth::Inherit(_)) => RequestAuth {
            mode: "none".into(),
            ..RequestAuth::default()
        },
        Some(BrunoAuth::Typed(map)) => auth_from_map(map),
    }
}

fn yaml_str(map: &HashMap<String, serde_yaml::Value>, key: &str) -> Option<String> {
    map.get(key).and_then(|v| {
        v.as_str()
            .map(|s| s.to_string())
            .or_else(|| v.as_i64().map(|n| n.to_string()))
            .or_else(|| v.as_f64().map(|n| n.to_string()))
            .or_else(|| v.as_bool().map(|b| b.to_string()))
    })
}

fn auth_from_map(map: &HashMap<String, serde_yaml::Value>) -> RequestAuth {
    let ty = yaml_str(map, "type").unwrap_or_else(|| "none".into());
    match ty.as_str() {
        "bearer" => RequestAuth {
            mode: "bearer".into(),
            token: yaml_str(map, "token"),
            ..RequestAuth::default()
        },
        "basic" => {
            // Support flat fields or nested `basic: { username, password }`
            let (username, password) = if let Some(serde_yaml::Value::Mapping(nested)) = map.get("basic")
            {
                let n: HashMap<String, serde_yaml::Value> = nested
                    .iter()
                    .filter_map(|(k, v)| k.as_str().map(|s| (s.to_string(), v.clone())))
                    .collect();
                (yaml_str(&n, "username"), yaml_str(&n, "password"))
            } else {
                (yaml_str(map, "username"), yaml_str(map, "password"))
            };
            RequestAuth {
                mode: "basic".into(),
                username,
                password,
                ..RequestAuth::default()
            }
        }
        "apikey" | "api-key" | "apiKey" => {
            let (key, value, placement) =
                if let Some(serde_yaml::Value::Mapping(nested)) = map.get("apikey") {
                    let n: HashMap<String, serde_yaml::Value> = nested
                        .iter()
                        .filter_map(|(k, v)| k.as_str().map(|s| (s.to_string(), v.clone())))
                        .collect();
                    (
                        yaml_str(&n, "key"),
                        yaml_str(&n, "value"),
                        yaml_str(&n, "placement"),
                    )
                } else {
                    (
                        yaml_str(map, "key"),
                        yaml_str(map, "value"),
                        yaml_str(map, "placement"),
                    )
                };
            RequestAuth {
                mode: "apikey".into(),
                key,
                value,
                placement,
                ..RequestAuth::default()
            }
        }
        "none" => RequestAuth {
            mode: "none".into(),
            ..RequestAuth::default()
        },
        "inherit" => RequestAuth {
            mode: "inherit".into(),
            ..RequestAuth::default()
        },
        other => RequestAuth {
            mode: other.into(),
            ..RequestAuth::default()
        },
    }
}

pub fn to_bruno_auth(auth: &RequestAuth) -> BrunoAuth {
    match auth.mode.as_str() {
        "inherit" | "" => BrunoAuth::Inherit("inherit".into()),
        "none" => {
            let mut map = HashMap::new();
            map.insert("type".into(), serde_yaml::Value::String("none".into()));
            BrunoAuth::Typed(map)
        }
        "bearer" => {
            let mut map = HashMap::new();
            map.insert("type".into(), serde_yaml::Value::String("bearer".into()));
            map.insert(
                "token".into(),
                serde_yaml::Value::String(auth.token.clone().unwrap_or_default()),
            );
            BrunoAuth::Typed(map)
        }
        "basic" => {
            let mut map = HashMap::new();
            map.insert("type".into(), serde_yaml::Value::String("basic".into()));
            map.insert(
                "username".into(),
                serde_yaml::Value::String(auth.username.clone().unwrap_or_default()),
            );
            map.insert(
                "password".into(),
                serde_yaml::Value::String(auth.password.clone().unwrap_or_default()),
            );
            BrunoAuth::Typed(map)
        }
        "apikey" => {
            let mut map = HashMap::new();
            map.insert("type".into(), serde_yaml::Value::String("apikey".into()));
            map.insert(
                "key".into(),
                serde_yaml::Value::String(
                    auth.key
                        .clone()
                        .unwrap_or_else(|| "X-API-Key".into()),
                ),
            );
            map.insert(
                "value".into(),
                serde_yaml::Value::String(auth.value.clone().unwrap_or_default()),
            );
            map.insert(
                "placement".into(),
                serde_yaml::Value::String(
                    auth.placement
                        .clone()
                        .unwrap_or_else(|| "header".into()),
                ),
            );
            BrunoAuth::Typed(map)
        }
        other => {
            let mut map = HashMap::new();
            map.insert("type".into(), serde_yaml::Value::String(other.into()));
            BrunoAuth::Typed(map)
        }
    }
}

fn read_folder_auth(dir: &Path) -> Option<RequestAuth> {
    for name in ["folder.yml", "folder.yaml"] {
        let path = dir.join(name);
        if !path.exists() {
            continue;
        }
        let Ok(text) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(meta) = serde_yaml::from_str::<BrunoRequestFile>(&text) else {
            continue;
        };
        // Prefer top-level auth if present; Bruno folder auth often lives under http too.
        if meta.http.as_ref().and_then(|h| h.auth.as_ref()).is_some() {
            return Some(parse_bruno_auth(&meta.http.as_ref().unwrap().auth));
        }
        // Some folder.yml only have info + optional auth via typed empty http
        return Some(RequestAuth {
            mode: "none".into(),
            ..RequestAuth::default()
        });
    }
    None
}

/// Walk parent folders of `request_relative` under `root` and resolve inherit chain.
pub fn resolve_auth(root: &Path, request_relative: Option<&str>, request_auth: &RequestAuth) -> RequestAuth {
    if request_auth.mode != "inherit" {
        return request_auth.clone();
    }

    let rel = request_relative.unwrap_or("").replace('\\', "/");
    let mut dir = if rel.is_empty() {
        root.to_path_buf()
    } else {
        root.join(Path::new(&rel).parent().unwrap_or(Path::new("")))
    };

    loop {
        if let Some(auth) = read_folder_auth(&dir) {
            if auth.mode != "inherit" {
                return auth;
            }
        }
        if dir == root {
            break;
        }
        match dir.parent() {
            Some(p) if p.starts_with(root) || p == root => dir = p.to_path_buf(),
            _ => break,
        }
    }

    // Collection / workspace root: no folder auth → none
    RequestAuth {
        mode: "none".into(),
        ..RequestAuth::default()
    }
}

/// Apply resolved auth onto header/query lists (does not interpolate).
pub fn apply_auth_to_parts(
    auth: &RequestAuth,
    headers: &mut Vec<KeyValue>,
    query: &mut Vec<KeyValue>,
) {
    match auth.mode.as_str() {
        "bearer" => {
            let token = auth.token.clone().unwrap_or_default();
            if token.is_empty() {
                return;
            }
            upsert_header(headers, "Authorization", &format!("Bearer {token}"));
        }
        "basic" => {
            let user = auth.username.clone().unwrap_or_default();
            let pass = auth.password.clone().unwrap_or_default();
            let raw = format!("{user}:{pass}");
            let encoded = base64_encode(raw.as_bytes());
            upsert_header(headers, "Authorization", &format!("Basic {encoded}"));
        }
        "apikey" => {
            let key = auth
                .key
                .clone()
                .unwrap_or_else(|| "X-API-Key".into());
            let value = auth.value.clone().unwrap_or_default();
            let placement = auth
                .placement
                .clone()
                .unwrap_or_else(|| "header".into());
            if placement == "query" || placement == "queryparams" {
                upsert_query(query, &key, &value);
            } else {
                upsert_header(headers, &key, &value);
            }
        }
        _ => {}
    }
}

fn upsert_header(headers: &mut Vec<KeyValue>, key: &str, value: &str) {
    if let Some(h) = headers
        .iter_mut()
        .find(|h| h.key.eq_ignore_ascii_case(key))
    {
        h.value = value.to_string();
        h.enabled = true;
    } else {
        headers.push(KeyValue {
            key: key.to_string(),
            value: value.to_string(),
            enabled: true,
        });
    }
}

fn upsert_query(query: &mut Vec<KeyValue>, key: &str, value: &str) {
    if let Some(q) = query.iter_mut().find(|q| q.key == key) {
        q.value = value.to_string();
        q.enabled = true;
    } else {
        query.push(KeyValue {
            key: key.to_string(),
            value: value.to_string(),
            enabled: true,
        });
    }
}

fn base64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::new();
    for chunk in bytes.chunks(3) {
        let mut buf = [0u8; 3];
        for (i, b) in chunk.iter().enumerate() {
            buf[i] = *b;
        }
        let n = ((buf[0] as u32) << 16) | ((buf[1] as u32) << 8) | (buf[2] as u32);
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

/// Read auth from folder.yml for editing / tree display.
pub fn load_folder_auth(root: &Path, folder_relative: &str) -> RequestAuth {
    let dir = if folder_relative.is_empty() {
        root.to_path_buf()
    } else {
        root.join(folder_relative)
    };
    read_folder_auth(&dir).unwrap_or(RequestAuth {
        mode: "none".into(),
        ..RequestAuth::default()
    })
}

pub fn save_folder_auth(
    root: &Path,
    folder_relative: &str,
    auth: &RequestAuth,
) -> Result<(), crate::project::ProjectError> {
    let dir = if folder_relative.is_empty() {
        root.to_path_buf()
    } else {
        root.join(folder_relative)
    };
    fs::create_dir_all(&dir)?;
    let path = if dir.join("folder.yml").exists() || !dir.join("folder.yaml").exists() {
        dir.join("folder.yml")
    } else {
        dir.join("folder.yaml")
    };

    let mut meta = if path.exists() {
        let text = fs::read_to_string(&path)?;
        serde_yaml::from_str::<BrunoRequestFile>(&text)
            .unwrap_or_else(|_| default_folder_meta(&dir))
    } else {
        default_folder_meta(&dir)
    };

    let http = meta.http.get_or_insert_with(|| bruno::BrunoHttp {
        method: String::new(),
        url: String::new(),
        headers: vec![],
        params: None,
        body: None,
        auth: None,
    });
    http.auth = Some(to_bruno_auth(auth));

    let text =
        serde_yaml::to_string(&meta).map_err(|e| crate::project::ProjectError::Yaml(e.to_string()))?;
    fs::write(path, text)?;
    Ok(())
}

fn default_folder_meta(dir: &Path) -> BrunoRequestFile {
    let name = dir
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("folder")
        .to_string();
    BrunoRequestFile {
        info: bruno::BrunoInfo {
            name,
            r#type: "folder".into(),
            seq: Some(1),
            tags: vec![],
        },
        http: None,
        settings: None,
        runtime: None,
        docs: None,
    }
}
