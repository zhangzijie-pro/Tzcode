use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

pub fn app_config_dir() -> Result<PathBuf, String> {
    let dir = dirs::config_dir()
        .ok_or_else(|| "cannot resolve config dir".to_string())?
        .join("tzcode");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

pub fn config_path(name: &str) -> Result<PathBuf, String> {
    Ok(app_config_dir()?.join(name))
}

pub fn read_json<T: for<'de> Deserialize<'de>>(name: &str, default: T) -> T {
    match config_path(name).ok().and_then(|p| fs::read_to_string(p).ok()) {
        Some(s) => serde_json::from_str(&s).unwrap_or(default),
        None => default,
    }
}

pub fn write_json<T: Serialize>(name: &str, value: &T) -> Result<(), String> {
    let path = config_path(name)?;
    let s = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    fs::write(path, s).map_err(|e| e.to_string())
}

const SERVICE: &str = "tzcode";

pub fn save_api_key(provider: &str, key: &str) -> Result<(), String> {
    let entry = keyring::Entry::new(SERVICE, provider).map_err(|e| e.to_string())?;
    entry.set_password(key).map_err(|e| e.to_string())
}

pub fn get_api_key(provider: &str) -> Result<Option<String>, String> {
    let entry = keyring::Entry::new(SERVICE, provider).map_err(|e| e.to_string())?;
    match entry.get_password() {
        Ok(p) => Ok(Some(p)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => {
            // Fallback file store (dev / headless)
            let path = config_path(&format!("keys/{provider}.key"))?;
            if path.exists() {
                Ok(Some(fs::read_to_string(path).map_err(|e| e.to_string())?))
            } else {
                Err(e.to_string())
            }
        }
    }
}

pub fn delete_api_key(provider: &str) -> Result<(), String> {
    let entry = keyring::Entry::new(SERVICE, provider).map_err(|e| e.to_string())?;
    let _ = entry.delete_credential();
    let path = config_path(&format!("keys/{provider}.key"))?;
    if path.exists() {
        let _ = fs::remove_file(path);
    }
    Ok(())
}

/// Persist key to file as fallback when keyring fails (CI/headless).
pub fn save_api_key_fallback(provider: &str, key: &str) -> Result<(), String> {
    let dir = app_config_dir()?.join("keys");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    fs::write(dir.join(format!("{provider}.key")), key).map_err(|e| e.to_string())
}
