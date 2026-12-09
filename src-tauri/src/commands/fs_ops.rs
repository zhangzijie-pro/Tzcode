use crate::services::language::detect_language;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Serialize, Clone)]
pub struct DirEntryInfo {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub children: Option<Vec<DirEntryInfo>>,
}

#[derive(Debug, Serialize)]
pub struct FilePayload {
    pub path: String,
    pub content: String,
    pub language: String,
}

fn is_probably_binary(bytes: &[u8]) -> bool {
    bytes.iter().take(8000).any(|&b| b == 0)
}

#[tauri::command]
pub fn open_folder_dialog(app: tauri::AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let path = app.dialog().file().blocking_pick_folder();
    Ok(path.and_then(|p| p.into_path().ok()).map(|p| p.to_string_lossy().to_string()))
}

#[tauri::command]
pub fn read_dir_tree(root: String, depth: Option<u32>) -> Result<Vec<DirEntryInfo>, String> {
    let max_depth = depth.unwrap_or(3);
    read_dir_recursive(Path::new(&root), 0, max_depth)
}

fn read_dir_recursive(path: &Path, depth: u32, max_depth: u32) -> Result<Vec<DirEntryInfo>, String> {
    let mut entries = Vec::new();
    let rd = fs::read_dir(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let mut items: Vec<_> = rd.filter_map(|e| e.ok()).collect();
    items.sort_by_key(|e| {
        let is_dir = e.file_type().map(|t| t.is_dir()).unwrap_or(false);
        (!is_dir, e.file_name().to_string_lossy().to_lowercase())
    });
    for entry in items {
        let name = entry.file_name().to_string_lossy().to_string();
        if name == ".git" || name == "node_modules" || name == "target" || name == "dist" {
            continue;
        }
        let full = entry.path();
        let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
        let children = if is_dir && depth + 1 < max_depth {
            Some(read_dir_recursive(&full, depth + 1, max_depth)?)
        } else if is_dir {
            Some(vec![])
        } else {
            None
        };
        entries.push(DirEntryInfo {
            name,
            path: full.to_string_lossy().to_string(),
            is_dir,
            children,
        });
    }
    Ok(entries)
}

#[tauri::command]
pub fn read_text_file(path: String) -> Result<FilePayload, String> {
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    if is_probably_binary(&bytes) {
        return Err("binary file not supported in editor".into());
    }
    let content = String::from_utf8_lossy(&bytes).to_string();
    let language = detect_language(&path, Some(&content));
    Ok(FilePayload {
        path,
        content,
        language,
    })
}

#[tauri::command]
pub fn write_text_file(path: String, content: String) -> Result<(), String> {
    if let Some(parent) = Path::new(&path).parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&path, content).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_file(path: String) -> Result<(), String> {
    if Path::new(&path).exists() {
        return Err("file already exists".into());
    }
    if let Some(parent) = Path::new(&path).parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&path, "").map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_directory(path: String) -> Result<(), String> {
    fs::create_dir_all(&path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_path(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if p.is_dir() {
        fs::remove_dir_all(p).map_err(|e| e.to_string())
    } else {
        fs::remove_file(p).map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn rename_path(from: String, to: String) -> Result<(), String> {
    if Path::new(&to).exists() {
        return Err("a file or folder with that name already exists".into());
    }
    fs::rename(from, to).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn detect_file_language(path: String, content: Option<String>) -> Result<String, String> {
    Ok(detect_language(&path, content.as_deref()))
}

#[tauri::command]
pub fn list_editor_languages() -> Vec<String> {
    crate::services::language::supported_languages()
        .into_iter()
        .map(|s| s.to_string())
        .collect()
}
