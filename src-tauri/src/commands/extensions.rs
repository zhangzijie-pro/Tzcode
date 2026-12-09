use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtensionManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub main: String,
    pub contributes: Option<ExtensionContributes>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtensionContributes {
    pub commands: Option<Vec<ExtensionCommand>>,
    pub views: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtensionCommand {
    pub id: String,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LoadedExtension {
    pub manifest: ExtensionManifest,
    pub root: String,
    pub script: String,
}

fn extensions_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        roots.push(cwd.join("extensions"));
        roots.push(cwd.join("../extensions"));
    }
    if let Some(cfg) = dirs::config_dir() {
        roots.push(cfg.join("tzcode/extensions"));
    }
    roots
}

#[tauri::command]
pub fn list_extensions() -> Result<Vec<LoadedExtension>, String> {
    let mut loaded = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for root in extensions_roots() {
        if !root.is_dir() {
            continue;
        }
        for entry in fs::read_dir(&root).map_err(|e| e.to_string())? {
            let entry = entry.map_err(|e| e.to_string())?;
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let manifest_path = path.join("package.json");
            if !manifest_path.exists() {
                continue;
            }
            let text = fs::read_to_string(&manifest_path).map_err(|e| e.to_string())?;
            let manifest: ExtensionManifest =
                serde_json::from_str(&text).map_err(|e| e.to_string())?;
            if !seen.insert(manifest.id.clone()) {
                continue;
            }
            let script_path = path.join(&manifest.main);
            let script = if script_path.exists() {
                fs::read_to_string(&script_path).unwrap_or_default()
            } else {
                String::new()
            };
            loaded.push(LoadedExtension {
                manifest,
                root: path.to_string_lossy().to_string(),
                script,
            });
        }
    }
    Ok(loaded)
}

#[tauri::command]
pub fn get_extensions_dir() -> Result<String, String> {
    let dir = crate::services::config::app_config_dir()?.join("extensions");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.to_string_lossy().to_string())
}

/// Minimal remote foundation: record SSH remote workspace targets (connection executed later).
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct RemoteTargets {
    pub targets: Vec<RemoteTarget>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RemoteTarget {
    pub id: String,
    pub name: String,
    pub host: String,
    pub user: String,
    pub port: u16,
    pub path: String,
}

#[tauri::command]
pub fn load_remote_targets() -> RemoteTargets {
    crate::services::config::read_json("remote.json", RemoteTargets::default())
}

#[tauri::command]
pub fn save_remote_targets(targets: RemoteTargets) -> Result<(), String> {
    crate::services::config::write_json("remote.json", &targets)
}

#[tauri::command]
pub async fn test_ssh_remote(user: String, host: String, port: u16) -> Result<String, String> {
    if user.trim().is_empty() || host.trim().is_empty() || port == 0 {
        return Err("SSH requires a user, host and a valid port".into());
    }
    tauri::async_runtime::spawn_blocking(move || probe_ssh(user, host, port))
        .await
        .map_err(|e| e.to_string())?
}

fn probe_ssh(user: String, host: String, port: u16) -> Result<String, String> {
    // Foundation only: try `ssh -o BatchMode=yes -p port user@host echo ok`
    let target = format!("{user}@{host}");
    let out = std::process::Command::new("ssh")
        .args([
            "-o",
            "BatchMode=yes",
            "-o",
            "ConnectTimeout=5",
            "-p",
            &port.to_string(),
            "--",
            &target,
            "echo",
            "tzcode-remote-ok",
        ])
        .output()
        .map_err(|e| format!("ssh not available or failed to spawn: {e}"))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
        Err(format!(
            "ssh failed: {}",
            String::from_utf8_lossy(&out.stderr)
        ))
    }
}

#[tauri::command]
pub fn ensure_sample_extension(project_root: Option<String>) -> Result<String, String> {
    let root = match project_root {
        Some(root) => Path::new(&root).join("extensions"),
        None => PathBuf::from(get_extensions_dir()?),
    };
    let dir = root.join("sample-hello");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let manifest = r#"{
  "id": "sample-hello",
  "name": "Sample Hello",
  "version": "0.1.0",
  "description": "Demo Tzcode extension that contributes a command",
  "main": "main.js",
  "contributes": {
    "commands": [{ "id": "sample.hello", "title": "Say Hello" }]
  }
}"#;
    let main_js = r#"export function activate(api) {
  api.registerCommand('sample.hello', () => {
    api.notify('Hello from Sample Hello extension!');
  });
  return { dispose() {} };
}
"#;
    use std::io::Write;
    for (name, contents) in [("main.js", main_js), ("package.json", manifest)] {
        match fs::File::create_new(dir.join(name)) {
            Ok(mut file) => file
                .write_all(contents.as_bytes())
                .map_err(|e| e.to_string())?,
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(error) => return Err(error.to_string()),
        }
    }
    Ok(dir.to_string_lossy().to_string())
}
