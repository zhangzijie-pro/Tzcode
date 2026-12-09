use serde::Serialize;
use std::path::Path;

#[derive(Debug, Serialize)]
pub struct GitStatusEntry {
    pub path: String,
    pub status: String,
    pub staged: bool,
}

#[derive(Debug, Serialize)]
pub struct GitStatus {
    pub branch: String,
    pub workdir: Option<String>,
    pub entries: Vec<GitStatusEntry>,
    pub is_repo: bool,
}

#[derive(Debug, Serialize)]
pub struct GitCommitInfo {
    pub id: String,
    pub summary: String,
    pub author: String,
    pub time: i64,
}

fn open_repo(root: &str) -> Result<git2::Repository, String> {
    git2::Repository::discover(Path::new(root)).map_err(|e| e.to_string())
}

fn status_char(s: git2::Status) -> String {
    if s.is_index_new() || s.is_wt_new() {
        "A".into()
    } else if s.is_index_modified()
        || s.is_wt_modified()
        || s.is_index_typechange()
        || s.is_wt_typechange()
    {
        "M".into()
    } else if s.is_index_deleted() || s.is_wt_deleted() {
        "D".into()
    } else if s.is_index_renamed() || s.is_wt_renamed() {
        "R".into()
    } else if s.is_conflicted() {
        "U".into()
    } else {
        "?".into()
    }
}

#[tauri::command]
pub fn git_status(root: String) -> Result<GitStatus, String> {
    let repo = match open_repo(&root) {
        Ok(r) => r,
        Err(_) => {
            return Ok(GitStatus {
                branch: String::new(),
                workdir: None,
                entries: vec![],
                is_repo: false,
            })
        }
    };
    let branch = repo
        .head()
        .ok()
        .filter(|head| head.is_branch())
        .and_then(|head| head.shorthand().map(str::to_owned))
        .or_else(|| {
            repo.find_reference("HEAD").ok().and_then(|head| {
                head.symbolic_target()?
                    .strip_prefix("refs/heads/")
                    .map(str::to_owned)
            })
        })
        .unwrap_or_else(|| "HEAD".into());

    let mut opts = git2::StatusOptions::new();
    opts.include_untracked(true).recurse_untracked_dirs(true);
    let statuses = repo.statuses(Some(&mut opts)).map_err(|e| e.to_string())?;
    let mut entries = Vec::new();
    for entry in statuses.iter() {
        let Some(path) = entry.path() else { continue };
        let st = entry.status();
        let index_flags = git2::Status::INDEX_NEW
            | git2::Status::INDEX_MODIFIED
            | git2::Status::INDEX_DELETED
            | git2::Status::INDEX_RENAMED
            | git2::Status::INDEX_TYPECHANGE;
        let staged = st & index_flags;
        let unstaged = st - index_flags;
        for (flags, staged) in [(staged, true), (unstaged, false)] {
            if !flags.is_empty() {
                entries.push(GitStatusEntry {
                    path: path.to_string(),
                    status: status_char(flags),
                    staged,
                });
            }
        }
    }
    Ok(GitStatus {
        workdir: repo
            .workdir()
            .map(|path| path.to_string_lossy().into_owned()),
        branch,
        entries,
        is_repo: true,
    })
}

#[tauri::command]
pub fn git_diff_file(root: String, path: String) -> Result<String, String> {
    // Prefer CLI for readable unified diff
    let out = std::process::Command::new("git")
        .args(["-C", &root, "diff", "--", &path])
        .output()
        .map_err(|e| e.to_string())?;
    let mut text = String::from_utf8_lossy(&out.stdout).to_string();
    if text.trim().is_empty() {
        let staged = std::process::Command::new("git")
            .args(["-C", &root, "diff", "--cached", "--", &path])
            .output()
            .map_err(|e| e.to_string())?;
        text = String::from_utf8_lossy(&staged.stdout).to_string();
    }
    Ok(text)
}

#[tauri::command]
pub fn git_log(root: String, limit: Option<usize>) -> Result<Vec<GitCommitInfo>, String> {
    let repo = open_repo(&root)?;
    if repo
        .head()
        .is_err_and(|e| e.code() == git2::ErrorCode::UnbornBranch)
    {
        return Ok(Vec::new());
    }
    let mut revwalk = repo.revwalk().map_err(|e| e.to_string())?;
    revwalk.push_head().map_err(|e| e.to_string())?;
    let lim = limit.unwrap_or(30);
    let mut out = Vec::new();
    for (i, oid) in revwalk.enumerate() {
        if i >= lim {
            break;
        }
        let oid = oid.map_err(|e| e.to_string())?;
        let commit = repo.find_commit(oid).map_err(|e| e.to_string())?;
        out.push(GitCommitInfo {
            id: oid.to_string()[..7.min(oid.to_string().len())].to_string(),
            summary: commit.summary().unwrap_or("").to_string(),
            author: commit.author().name().unwrap_or("").to_string(),
            time: commit.time().seconds(),
        });
    }
    Ok(out)
}

#[tauri::command]
pub fn git_commit(
    root: String,
    message: String,
    stage_all: Option<bool>,
) -> Result<String, String> {
    if stage_all.unwrap_or(false) {
        let out = std::process::Command::new("git")
            .args(["-C", &root, "add", "-A"])
            .output()
            .map_err(|e| e.to_string())?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).to_string());
        }
    }
    let out = std::process::Command::new("git")
        .args(["-C", &root, "commit", "-m", &message])
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

#[tauri::command]
pub fn git_branches(root: String) -> Result<Vec<String>, String> {
    let repo = open_repo(&root)?;
    let mut names = Vec::new();
    let branches = repo
        .branches(Some(git2::BranchType::Local))
        .map_err(|e| e.to_string())?;
    for b in branches {
        let (branch, _) = b.map_err(|e| e.to_string())?;
        if let Ok(Some(name)) = branch.name() {
            names.push(name.to_string());
        }
    }
    Ok(names)
}

#[tauri::command]
pub fn git_checkout(root: String, branch: String) -> Result<(), String> {
    let out = std::process::Command::new("git")
        .args(["-C", &root, "checkout", &branch])
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).to_string());
    }
    Ok(())
}

#[tauri::command]
pub fn git_stage(root: String, paths: Vec<String>) -> Result<(), String> {
    if paths.is_empty() {
        return Err("no paths to stage".into());
    }
    let mut args = vec!["-C", &root, "add", "--"];
    let owned: Vec<&str> = paths.iter().map(|s| s.as_str()).collect();
    for p in &owned {
        args.push(p);
    }
    let out = std::process::Command::new("git")
        .args(&args)
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).to_string());
    }
    Ok(())
}

#[tauri::command]
pub fn git_unstage(root: String, paths: Vec<String>) -> Result<(), String> {
    if paths.is_empty() {
        return Err("no paths to unstage".into());
    }
    let repo = open_repo(&root)?;
    let mut args = vec!["-C".to_string(), root];
    if repo
        .head()
        .is_err_and(|e| e.code() == git2::ErrorCode::UnbornBranch)
    {
        args.extend(["rm".into(), "--cached".into(), "-f".into()]);
    } else {
        args.extend(["restore".into(), "--staged".into()]);
    }
    args.push("--".into());
    args.extend(paths);
    let out = std::process::Command::new("git")
        .args(&args)
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).to_string());
    }
    Ok(())
}

#[tauri::command]
pub fn git_stage_all(root: String) -> Result<(), String> {
    let out = std::process::Command::new("git")
        .args(["-C", &root, "add", "-A"])
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).to_string());
    }
    Ok(())
}

#[tauri::command]
pub fn git_file_at_head(root: String, path: String) -> Result<String, String> {
    let out = std::process::Command::new("git")
        .args(["-C", &root, "show", &format!("HEAD:{path}")])
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        // new untracked file
        return Ok(String::new());
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

#[tauri::command]
pub fn git_file_at_index(root: String, path: String) -> Result<String, String> {
    let repo = open_repo(&root)?;
    let index = repo.index().map_err(|e| e.to_string())?;
    let Some(entry) = index.get_path(Path::new(&path), 0) else {
        return Ok(String::new());
    };
    let blob = repo.find_blob(entry.id).map_err(|e| e.to_string())?;
    if blob.is_binary() {
        return Err("binary file not supported in diff editor".into());
    }
    Ok(String::from_utf8_lossy(blob.content()).into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    struct TempRepo(PathBuf);

    impl Drop for TempRepo {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn shows_index_and_worktree_changes_for_the_same_file() {
        let temp =
            TempRepo(std::env::temp_dir().join(format!("tzcode-git-{}", uuid::Uuid::new_v4())));
        let repo = git2::Repository::init(&temp.0).unwrap();
        let root = temp.0.to_string_lossy().into_owned();
        assert!(git_log(root.clone(), None).unwrap().is_empty());

        let path = Path::new("example.txt");
        let file = temp.0.join(path);
        fs::write(&file, "committed").unwrap();
        let mut index = repo.index().unwrap();
        index.add_path(path).unwrap();
        let tree = repo.find_tree(index.write_tree().unwrap()).unwrap();
        let author = git2::Signature::now("Tzcode Test", "test@example.invalid").unwrap();
        repo.commit(Some("HEAD"), &author, &author, "Initial file", &tree, &[])
            .unwrap();

        fs::write(&file, "staged content").unwrap();
        index.add_path(path).unwrap();
        index.write().unwrap();
        fs::write(&file, "working copy").unwrap();

        let status = git_status(root.clone()).unwrap();
        assert!(status.is_repo);
        assert_eq!(status.entries.len(), 2);
        assert!(status
            .entries
            .iter()
            .any(|entry| entry.path == "example.txt" && entry.staged));
        assert!(status
            .entries
            .iter()
            .any(|entry| entry.path == "example.txt" && !entry.staged));
        assert_eq!(
            git_file_at_index(root, "example.txt".to_string()).unwrap(),
            "staged content"
        );
    }
}
