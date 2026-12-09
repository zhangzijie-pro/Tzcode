use ignore::WalkBuilder;
use serde::Serialize;
use std::fs;
use std::path::Path;

#[derive(Debug, Serialize, Clone)]
pub struct SearchHit {
    pub path: String,
    pub line: usize,
    pub text: String,
}

#[tauri::command]
pub fn search_workspace(
    root: String,
    query: String,
    case_sensitive: Option<bool>,
    max_results: Option<usize>,
) -> Result<Vec<SearchHit>, String> {
    if query.trim().is_empty() {
        return Ok(vec![]);
    }
    let case_sensitive = case_sensitive.unwrap_or(false);
    let max_results = max_results.unwrap_or(200);
    let needle = if case_sensitive {
        query.clone()
    } else {
        query.to_lowercase()
    };

    let mut hits = Vec::new();
    let walker = WalkBuilder::new(Path::new(&root))
        .hidden(false)
        .git_ignore(true)
        .build();

    for entry in walker.flatten() {
        if !entry.file_type().map(|t| t.is_file()).unwrap_or(false) {
            continue;
        }
        let path = entry.path();
        let name = path.to_string_lossy();
        if name.contains("/target/")
            || name.contains("/node_modules/")
            || name.contains("/.git/")
            || name.contains("/dist/")
        {
            continue;
        }
        let Ok(bytes) = fs::read(path) else { continue };
        if bytes.iter().take(4096).any(|&b| b == 0) {
            continue;
        }
        let Ok(content) = String::from_utf8(bytes) else { continue };
        for (idx, line) in content.lines().enumerate() {
            let hay = if case_sensitive {
                line.to_string()
            } else {
                line.to_lowercase()
            };
            if hay.contains(&needle) {
                hits.push(SearchHit {
                    path: path.to_string_lossy().to_string(),
                    line: idx + 1,
                    text: line.chars().take(300).collect(),
                });
                if hits.len() >= max_results {
                    return Ok(hits);
                }
            }
        }
    }
    Ok(hits)
}

#[tauri::command]
pub fn find_files_by_name(root: String, pattern: String, max_results: Option<usize>) -> Result<Vec<String>, String> {
    let max_results = max_results.unwrap_or(100);
    let pat = pattern.to_lowercase();
    let mut out = Vec::new();
    for entry in WalkBuilder::new(Path::new(&root)).git_ignore(true).build().flatten() {
        if !entry.file_type().map(|t| t.is_file()).unwrap_or(false) {
            continue;
        }
        let path = entry.path();
        let name = path
            .file_name()
            .map(|s| s.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        if name.contains(&pat) {
            out.push(path.to_string_lossy().to_string());
            if out.len() >= max_results {
                break;
            }
        }
    }
    Ok(out)
}
