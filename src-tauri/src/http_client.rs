use crate::auth::{apply_auth_to_parts, resolve_auth};
use crate::interpolate::{
    contains_vault_refs, interpolate, resolve_env_map, InterpolateError,
};
use crate::models::{HttpResponseView, KeyValue, RequestBody, SendRequestInput};
use crate::project;
use crate::vault_store::{self, VaultStore};
use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use reqwest::Client;
use std::collections::HashMap;
use std::path::Path;
use std::time::Instant;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum HttpError {
    #[error(transparent)]
    Interpolate(#[from] InterpolateError),
    #[error(transparent)]
    Project(#[from] project::ProjectError),
    #[error(transparent)]
    Vault(#[from] vault_store::VaultError),
    #[error("http error: {0}")]
    Reqwest(#[from] reqwest::Error),
    #[error("invalid header: {0}")]
    Header(String),
}

fn request_needs_vault(input: &SendRequestInput) -> bool {
    contains_vault_refs(&input.url)
        || contains_vault_refs(&input.body.content)
        || input
            .query
            .iter()
            .any(|q| contains_vault_refs(&q.key) || contains_vault_refs(&q.value))
        || input
            .headers
            .iter()
            .any(|h| contains_vault_refs(&h.key) || contains_vault_refs(&h.value))
        || contains_vault_refs(input.auth.token.as_deref().unwrap_or(""))
        || contains_vault_refs(input.auth.username.as_deref().unwrap_or(""))
        || contains_vault_refs(input.auth.password.as_deref().unwrap_or(""))
        || contains_vault_refs(input.auth.key.as_deref().unwrap_or(""))
        || contains_vault_refs(input.auth.value.as_deref().unwrap_or(""))
}

pub async fn send_request(input: SendRequestInput) -> Result<HttpResponseView, HttpError> {
    let mut vars: HashMap<String, String> = HashMap::new();
    let mut vault: Option<VaultStore> = None;
    let root = Path::new(&input.project_root);

    let env_needs_vault = if let Some(env_path) = &input.environment_path {
        let resolved = {
            let candidate = Path::new(env_path);
            if candidate.is_absolute() {
                candidate.to_path_buf()
            } else {
                root.join(candidate)
            }
        };
        let env = project::read_environment_file(&resolved)?;
        let needs = env.vars.values().any(|v| v.secret_ref().is_some());
        (Some(env), needs)
    } else {
        (None, false)
    };

    let needs_vault = env_needs_vault.1 || request_needs_vault(&input);
    if needs_vault {
        let vault_path = vault_store::vault_path_for_project(root)?;
        let password = input
            .vault_password
            .as_deref()
            .ok_or_else(|| InterpolateError::VaultLocked("vault".into()))?;
        vault = Some(VaultStore::unlock(&vault_path, password)?);
    }

    if let Some(env) = env_needs_vault.0 {
        vars = resolve_env_map(&env, vault.as_ref())?;
    }

    let mut headers_kv = input.headers.clone();
    let mut query_kv = input.query.clone();
    let resolved = resolve_auth(
        root,
        input.request_path.as_deref(),
        &input.auth,
    );
    let mut auth = resolved;
    // Interpolate auth credential fields before materializing headers.
    if let Some(t) = auth.token.take() {
        auth.token = Some(interpolate(&t, &vars, vault.as_ref())?);
    }
    if let Some(u) = auth.username.take() {
        auth.username = Some(interpolate(&u, &vars, vault.as_ref())?);
    }
    if let Some(p) = auth.password.take() {
        auth.password = Some(interpolate(&p, &vars, vault.as_ref())?);
    }
    if let Some(k) = auth.key.take() {
        auth.key = Some(interpolate(&k, &vars, vault.as_ref())?);
    }
    if let Some(v) = auth.value.take() {
        auth.value = Some(interpolate(&v, &vars, vault.as_ref())?);
    }
    apply_auth_to_parts(&auth, &mut headers_kv, &mut query_kv);

    let url = interpolate(&input.url, &vars, vault.as_ref())?;
    let method = input.method.to_uppercase();

    let mut query_pairs = Vec::new();
    for q in query_kv.iter().filter(|q| q.enabled && !q.key.is_empty()) {
        query_pairs.push((
            interpolate(&q.key, &vars, vault.as_ref())?,
            interpolate(&q.value, &vars, vault.as_ref())?,
        ));
    }

    let mut headers = HeaderMap::new();
    for h in headers_kv.iter().filter(|h| h.enabled && !h.key.is_empty()) {
        let key = interpolate(&h.key, &vars, vault.as_ref())?;
        let value = interpolate(&h.value, &vars, vault.as_ref())?;
        let name = HeaderName::from_bytes(key.as_bytes())
            .map_err(|e| HttpError::Header(e.to_string()))?;
        let val = HeaderValue::from_str(&value).map_err(|e| HttpError::Header(e.to_string()))?;
        headers.insert(name, val);
    }

    let client = Client::builder()
        .redirect(reqwest::redirect::Policy::limited(10))
        .build()?;

    let mut builder = client.request(
        method
            .parse()
            .unwrap_or(reqwest::Method::GET),
        &url,
    );
    builder = builder.headers(headers);
    if !query_pairs.is_empty() {
        builder = builder.query(&query_pairs);
    }
    builder = apply_body(builder, &input.body, &vars, vault.as_ref())?;

    let started = Instant::now();
    let response = builder.send().await?;
    let elapsed_ms = started.elapsed().as_millis() as u64;
    let status = response.status();
    let final_url = response.url().to_string();

    let mut header_view = Vec::new();
    for (name, value) in response.headers().iter() {
        header_view.push(KeyValue {
            key: name.to_string(),
            value: value.to_str().unwrap_or("").to_string(),
            enabled: true,
        });
    }

    let bytes = response.bytes().await?;
    let size_bytes = bytes.len();
    let body = String::from_utf8_lossy(&bytes).to_string();
    let body_json = serde_json::from_str(&body).ok();

    Ok(HttpResponseView {
        status: status.as_u16(),
        status_text: status
            .canonical_reason()
            .unwrap_or("")
            .to_string(),
        headers: header_view,
        body,
        body_json,
        elapsed_ms,
        size_bytes,
        url: final_url,
    })
}

fn apply_body(
    builder: reqwest::RequestBuilder,
    body: &RequestBody,
    vars: &HashMap<String, String>,
    vault: Option<&VaultStore>,
) -> Result<reqwest::RequestBuilder, HttpError> {
    match body.r#type.as_str() {
        "none" | "" => Ok(builder),
        "json" => {
            let content = interpolate(&body.content, vars, vault)?;
            Ok(builder
                .header("Content-Type", "application/json")
                .body(content))
        }
        "raw" | "text" => {
            let content = interpolate(&body.content, vars, vault)?;
            Ok(builder.body(content))
        }
        "form" => {
            let content = interpolate(&body.content, vars, vault)?;
            let mut form = Vec::new();
            for line in content.lines() {
                let line = line.trim();
                if line.is_empty() {
                    continue;
                }
                if let Some((k, v)) = line.split_once('=') {
                    form.push((k.to_string(), v.to_string()));
                }
            }
            Ok(builder.form(&form))
        }
        other => {
            let content = interpolate(&body.content, vars, vault)?;
            Ok(builder
                .header("Content-Type", other)
                .body(content))
        }
    }
}
