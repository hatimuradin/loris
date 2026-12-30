use crate::models::{EnvValue, EnvironmentFile};
use crate::vault_store::VaultStore;
use regex::Regex;
use std::collections::HashMap;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum InterpolateError {
    #[error("undefined variable: {0}")]
    Undefined(String),
    #[error("vault is locked; unlock to resolve secret '{0}'")]
    VaultLocked(String),
    #[error("secret '{0}' not found in vault")]
    MissingSecret(String),
    #[error(transparent)]
    Vault(#[from] crate::vault_store::VaultError),
}

pub fn resolve_env_map(
    env: &EnvironmentFile,
    vault: Option<&VaultStore>,
) -> Result<HashMap<String, String>, InterpolateError> {
    let mut out = HashMap::new();
    for (key, value) in &env.vars {
        match value {
            EnvValue::Plain(v) => {
                out.insert(key.clone(), v.clone());
            }
            EnvValue::Secret { secret } => {
                let Some(store) = vault else {
                    return Err(InterpolateError::VaultLocked(secret.clone()));
                };
                let resolved = store
                    .get(secret)?
                    .ok_or_else(|| InterpolateError::MissingSecret(secret.clone()))?;
                out.insert(key.clone(), resolved);
            }
        }
    }
    Ok(out)
}

/// True if the text contains a direct vault ref like `{{@apiKey}}`.
pub fn contains_vault_refs(input: &str) -> bool {
    input.contains("{{@") || input.contains("{{ @")
}

pub fn interpolate(
    input: &str,
    vars: &HashMap<String, String>,
    vault: Option<&VaultStore>,
) -> Result<String, InterpolateError> {
    // {{name}} env/plain var, {{@name}} direct vault secret
    let re = Regex::new(r"\{\{\s*(@?)([a-zA-Z0-9_.-]+)\s*\}\}").expect("regex");
    let mut error: Option<InterpolateError> = None;
    let replaced = re.replace_all(input, |caps: &regex::Captures| {
        if error.is_some() {
            return caps[0].to_string();
        }
        let is_secret = !caps[1].is_empty();
        let name = &caps[2];
        if is_secret {
            let Some(store) = vault else {
                error = Some(InterpolateError::VaultLocked(name.to_string()));
                return caps[0].to_string();
            };
            match store.get(name) {
                Ok(Some(v)) => v,
                Ok(None) => {
                    error = Some(InterpolateError::MissingSecret(name.to_string()));
                    caps[0].to_string()
                }
                Err(e) => {
                    error = Some(InterpolateError::Vault(e));
                    caps[0].to_string()
                }
            }
        } else {
            match vars.get(name) {
                Some(v) => v.clone(),
                None => {
                    error = Some(InterpolateError::Undefined(name.to_string()));
                    caps[0].to_string()
                }
            }
        }
    });
    if let Some(err) = error {
        return Err(err);
    }
    Ok(replaced.into_owned())
}

pub fn looks_like_secret_leak(content: &str, secret_values: &[String]) -> Option<String> {
    for secret in secret_values {
        if secret.len() >= 8 && content.contains(secret) {
            return Some(secret.clone());
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plain_var() {
        let mut vars = HashMap::new();
        vars.insert("base_url".into(), "https://example.com".into());
        let out = interpolate("{{base_url}}/x", &vars, None).unwrap();
        assert_eq!(out, "https://example.com/x");
    }

    #[test]
    fn vault_ref_requires_vault() {
        let vars = HashMap::new();
        let err = interpolate("Bearer {{@apiKey}}", &vars, None).unwrap_err();
        assert!(matches!(err, InterpolateError::VaultLocked(_)));
    }
}
