use crate::services::config::{read_json, write_json};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// How an agent reaches a model / tool.
/// - `api`: built-in HTTP provider (openai/anthropic/...)
/// - `openai_compatible`: any OpenAI-compatible base URL (local servers, vendor gateways)
/// - `cli`: spawn a local command template (e.g. `codex exec "{{prompt}}"`); stdout is the reply
///
/// Grok Bot / WorkBuddy: there is no verified public API/CLI in this repo.
/// Use `openai_compatible` with the vendor's documented endpoint, or `cli` with your own wrapper.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AgentBackendKind {
    Api,
    OpenaiCompatible,
    Cli,
}

impl Default for AgentBackendKind {
    fn default() -> Self {
        Self::Api
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentConfig {
    pub id: String,
    pub name: String,
    pub role: String,
    pub provider: String,
    pub model: String,
    pub system_prompt: String,
    pub enabled: bool,
    pub color: String,
    #[serde(default)]
    pub backend: AgentBackendKind,
    /// For openai_compatible / override
    #[serde(default)]
    pub base_url: Option<String>,
    /// For cli backends. Use `{{prompt}}`, `{{system}}`, `{{model}}` placeholders.
    #[serde(default)]
    pub cli_command: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AgentsFile {
    pub agents: Vec<AgentConfig>,
}

fn default_agents() -> AgentsFile {
    AgentsFile {
        agents: vec![
            AgentConfig {
                id: Uuid::new_v4().to_string(),
                name: "Architect".into(),
                role: "architect".into(),
                provider: "openai".into(),
                model: "gpt-4o-mini".into(),
                system_prompt: "You are a software architect. Propose clear designs. Use ```path:file fences for edits.".into(),
                enabled: true,
                color: "#7aa2f7".into(),
                backend: AgentBackendKind::Api,
                base_url: None,
                cli_command: None,
            },
            AgentConfig {
                id: Uuid::new_v4().to_string(),
                name: "Coder".into(),
                role: "coder".into(),
                provider: "deepseek".into(),
                model: "deepseek-chat".into(),
                system_prompt: "You are a careful coding agent. Prefer small diffs. Use ```path:file fences.".into(),
                enabled: true,
                color: "#9ece6a".into(),
                backend: AgentBackendKind::Api,
                base_url: None,
                cli_command: None,
            },
            AgentConfig {
                id: Uuid::new_v4().to_string(),
                name: "Codex CLI".into(),
                role: "coder".into(),
                provider: "codex-cli".into(),
                model: "codex".into(),
                system_prompt: "You are OpenAI Codex via local CLI.".into(),
                enabled: false,
                color: "#fbbf24".into(),
                backend: AgentBackendKind::Cli,
                base_url: None,
                cli_command: Some("codex exec \"{{prompt}}\"".into()),
            },
            AgentConfig {
                id: Uuid::new_v4().to_string(),
                name: "Grok (compat)".into(),
                role: "assistant".into(),
                provider: "xai".into(),
                model: "grok-3".into(),
                system_prompt: "You are Grok. Be helpful and direct.".into(),
                enabled: false,
                color: "#a78bfa".into(),
                backend: AgentBackendKind::Api,
                base_url: None,
                cli_command: None,
            },
            AgentConfig {
                id: Uuid::new_v4().to_string(),
                name: "WorkBuddy (compat)".into(),
                role: "assistant".into(),
                provider: "custom".into(),
                model: "workbuddy".into(),
                system_prompt: "You are WorkBuddy.".into(),
                enabled: false,
                color: "#fb7185".into(),
                backend: AgentBackendKind::OpenaiCompatible,
                base_url: Some("http://127.0.0.1:8000/v1".into()),
                cli_command: None,
            },
        ],
    }
}

#[tauri::command]
pub fn load_agents() -> AgentsFile {
    let file: AgentsFile = read_json("agents.json", default_agents());
    if file.agents.is_empty() {
        default_agents()
    } else {
        file
    }
}

#[tauri::command]
pub fn save_agents(agents: AgentsFile) -> Result<(), String> {
    write_json("agents.json", &agents)
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ProposedEdit {
    pub id: String,
    pub path: String,
    pub original: String,
    pub proposed: String,
    pub agent_name: String,
    pub applied: bool,
}

pub fn parse_path_fences(text: &str, agent_name: &str) -> Vec<ProposedEdit> {
    let mut out = Vec::new();
    let mut lines = text.lines().peekable();
    while let Some(line) = lines.next() {
        let trimmed = line.trim_start();
        if let Some(rest) = trimmed.strip_prefix("```path:") {
            let path = rest.trim().to_string();
            let mut body = String::new();
            for l in lines.by_ref() {
                if l.trim_start().starts_with("```") {
                    break;
                }
                body.push_str(l);
                body.push('\n');
            }
            out.push(ProposedEdit {
                id: Uuid::new_v4().to_string(),
                path,
                original: String::new(),
                proposed: body,
                agent_name: agent_name.to_string(),
                applied: false,
            });
        } else if trimmed.starts_with("```") {
            for l in lines.by_ref() {
                if l.trim_start().starts_with("```") {
                    break;
                }
            }
        }
    }
    out
}

#[tauri::command]
pub fn parse_agent_edits(text: String, agent_name: String) -> Vec<ProposedEdit> {
    parse_path_fences(&text, &agent_name)
}

#[tauri::command]
pub fn apply_edit(path: String, content: String) -> Result<(), String> {
    crate::commands::fs_ops::write_text_file(path, content)
}

#[tauri::command]
pub fn read_for_diff(path: String) -> Result<String, String> {
    match std::fs::read_to_string(&path) {
        Ok(s) => Ok(s),
        Err(_) => Ok(String::new()),
    }
}

// ---- Chat sessions ----

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    pub id: String,
    pub role: String,
    pub agent_id: Option<String>,
    pub agent_name: Option<String>,
    pub content: String,
    pub ts: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatSession {
    pub id: String,
    pub title: String,
    pub mode: String, // "single" | "group"
    pub agent_ids: Vec<String>,
    pub turn_order: Vec<String>,
    pub messages: Vec<ChatMessage>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ChatStore {
    pub sessions: Vec<ChatSession>,
    pub active_id: Option<String>,
}

#[tauri::command]
pub fn load_chat_store() -> ChatStore {
    read_json("chats.json", ChatStore::default())
}

#[tauri::command]
pub fn save_chat_store(store: ChatStore) -> Result<(), String> {
    write_json("chats.json", &store)
}

#[tauri::command]
pub fn create_chat_session(
    title: String,
    mode: String,
    agent_ids: Vec<String>,
    turn_order: Option<Vec<String>>,
) -> Result<ChatSession, String> {
    let now = chrono_now();
    let order = turn_order.unwrap_or_else(|| agent_ids.clone());
    let session = ChatSession {
        id: Uuid::new_v4().to_string(),
        title,
        mode,
        agent_ids,
        turn_order: order,
        messages: vec![],
        created_at: now,
        updated_at: now,
    };
    let mut store = load_chat_store();
    store.sessions.insert(0, session.clone());
    store.active_id = Some(session.id.clone());
    save_chat_store(store)?;
    Ok(session)
}

fn chrono_now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// Run a CLI agent template. Replaces {{prompt}} {{system}} {{model}}.
#[tauri::command]
pub async fn run_cli_agent(
    command_template: String,
    prompt: String,
    system: String,
    model: String,
) -> Result<String, String> {
    let cmd = command_template
        .replace("{{prompt}}", &prompt.replace('"', "'"))
        .replace("{{system}}", &system.replace('"', "'"))
        .replace("{{model}}", &model);

    let output = tokio::process::Command::new("bash")
        .arg("-lc")
        .arg(&cmd)
        .output()
        .await
        .map_err(|e| format!("failed to spawn CLI agent: {e}"))?;

    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    if !output.status.success() {
        return Err(format!(
            "CLI agent exited {}: {}\n{}",
            output.status.code().unwrap_or(-1),
            stderr,
            stdout
        ));
    }
    if stdout.trim().is_empty() {
        Ok(stderr)
    } else {
        Ok(stdout)
    }
}

#[tauri::command]
pub fn list_agent_backend_kinds() -> Vec<&'static str> {
    vec!["api", "openai_compatible", "cli"]
}
