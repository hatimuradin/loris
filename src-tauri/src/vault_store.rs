use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Key, Nonce};
use argon2::{Algorithm, Argon2, Params, Version};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use thiserror::Error;
use zeroize::Zeroize;

const MAGIC: &[u8] = b"LORISV1\0";
const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 12;
const KEY_LEN: usize = 32;

#[derive(Debug, Error)]
pub enum VaultError {
    #[error("vault not found")]
    NotFound,
    #[error("invalid vault password")]
    InvalidPassword,
    #[error("corrupt vault file")]
    Corrupt,
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
    #[error("crypto error")]
    Crypto,
    #[error("serialization error: {0}")]
    Serde(String),
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct VaultPayload {
    secrets: HashMap<String, String>,
}

#[derive(Debug, Default)]
pub struct VaultStore {
    secrets: HashMap<String, String>,
    unlocked: bool,
}

impl Drop for VaultStore {
    fn drop(&mut self) {
        for value in self.secrets.values_mut() {
            value.zeroize();
        }
        self.secrets.clear();
    }
}

impl VaultStore {
    pub fn is_unlocked(&self) -> bool {
        self.unlocked
    }

    pub fn secret_names(&self) -> Vec<String> {
        let mut names: Vec<_> = self.secrets.keys().cloned().collect();
        names.sort();
        names
    }

    pub fn get(&self, name: &str) -> Result<Option<String>, VaultError> {
        if !self.unlocked {
            return Err(VaultError::InvalidPassword);
        }
        Ok(self.secrets.get(name).cloned())
    }

    pub fn set(&mut self, name: String, value: String) -> Result<(), VaultError> {
        if !self.unlocked {
            return Err(VaultError::InvalidPassword);
        }
        self.secrets.insert(name, value);
        Ok(())
    }

    pub fn delete(&mut self, name: &str) -> Result<(), VaultError> {
        if !self.unlocked {
            return Err(VaultError::InvalidPassword);
        }
        self.secrets.remove(name);
        Ok(())
    }

    pub fn secret_values(&self) -> Vec<String> {
        self.secrets.values().cloned().collect()
    }

    pub fn create(path: &Path, password: &str) -> Result<Self, VaultError> {
        if path.exists() {
            return Err(VaultError::Corrupt);
        }
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let store = Self {
            secrets: HashMap::new(),
            unlocked: true,
        };
        store.save(path, password)?;
        Ok(store)
    }

    pub fn unlock(path: &Path, password: &str) -> Result<Self, VaultError> {
        let bytes = fs::read(path).map_err(|_| VaultError::NotFound)?;
        if bytes.len() < MAGIC.len() + SALT_LEN + NONCE_LEN + 16 {
            return Err(VaultError::Corrupt);
        }
        if &bytes[..MAGIC.len()] != MAGIC {
            return Err(VaultError::Corrupt);
        }
        let salt = &bytes[MAGIC.len()..MAGIC.len() + SALT_LEN];
        let nonce_bytes = &bytes[MAGIC.len() + SALT_LEN..MAGIC.len() + SALT_LEN + NONCE_LEN];
        let ciphertext = &bytes[MAGIC.len() + SALT_LEN + NONCE_LEN..];

        let key = derive_key(password, salt)?;
        let cipher = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(&key));
        let nonce = Nonce::from_slice(nonce_bytes);
        let plaintext = cipher
            .decrypt(nonce, ciphertext)
            .map_err(|_| VaultError::InvalidPassword)?;

        let payload: VaultPayload =
            serde_json::from_slice(&plaintext).map_err(|e| VaultError::Serde(e.to_string()))?;

        Ok(Self {
            secrets: payload.secrets,
            unlocked: true,
        })
    }

    pub fn save(&self, path: &Path, password: &str) -> Result<(), VaultError> {
        if !self.unlocked {
            return Err(VaultError::InvalidPassword);
        }
        let payload = VaultPayload {
            secrets: self.secrets.clone(),
        };
        let plaintext =
            serde_json::to_vec(&payload).map_err(|e| VaultError::Serde(e.to_string()))?;

        let mut salt = [0u8; SALT_LEN];
        let mut nonce_bytes = [0u8; NONCE_LEN];
        rand::thread_rng().fill_bytes(&mut salt);
        rand::thread_rng().fill_bytes(&mut nonce_bytes);

        let key = derive_key(password, &salt)?;
        let cipher = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(&key));
        let nonce = Nonce::from_slice(&nonce_bytes);
        let ciphertext = cipher
            .encrypt(nonce, plaintext.as_ref())
            .map_err(|_| VaultError::Crypto)?;

        let mut out = Vec::with_capacity(MAGIC.len() + SALT_LEN + NONCE_LEN + ciphertext.len());
        out.extend_from_slice(MAGIC);
        out.extend_from_slice(&salt);
        out.extend_from_slice(&nonce_bytes);
        out.extend_from_slice(&ciphertext);

        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(path, out)?;
        Ok(())
    }

    pub fn lock(&mut self) {
        for value in self.secrets.values_mut() {
            value.zeroize();
        }
        self.secrets.clear();
        self.unlocked = false;
    }
}

fn derive_key(password: &str, salt: &[u8]) -> Result<[u8; KEY_LEN], VaultError> {
    let params = Params::new(19_456, 2, 1, Some(KEY_LEN)).map_err(|_| VaultError::Crypto)?;
    let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut key = [0u8; KEY_LEN];
    argon2
        .hash_password_into(password.as_bytes(), salt, &mut key)
        .map_err(|_| VaultError::Crypto)?;
    Ok(key)
}

pub fn vault_path_for_project(project_root: &Path) -> Result<PathBuf, VaultError> {
    let data = dirs::data_dir().ok_or_else(|| {
        VaultError::Io(std::io::Error::new(
            std::io::ErrorKind::NotFound,
            "no data dir",
        ))
    })?;
    let canonical = project_root
        .canonicalize()
        .unwrap_or_else(|_| project_root.to_path_buf());
    let mut hasher = Sha256::new();
    hasher.update(canonical.to_string_lossy().as_bytes());
    let hash = hex::encode(hasher.finalize());
    Ok(data.join("loris").join("vaults").join(format!("{hash}.vault")))
}

pub fn vault_exists(project_root: &Path) -> bool {
    vault_path_for_project(project_root)
        .map(|p| p.exists())
        .unwrap_or(false)
}
