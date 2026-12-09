use crate::services::config::{get_api_key, save_api_key, save_api_key_fallback, delete_api_key};
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderInfo {
    pub id: String,
    pub name: String,
    pub models: Vec<String>,
    pub base_url: String,
    pub openai_compatible: bool,
}

pub fn builtin_providers() -> Vec<ProviderInfo> {
    vec![
        ProviderInfo {
            id: "openai".into(),
            name: "OpenAI".into(),
            models: vec!["gpt-4.1".into(), "gpt-4o".into(), "gpt-4o-mini".into(), "o3-mini".into()],
            base_url: "https://api.openai.com/v1".into(),
            openai_compatible: true,
        },
        ProviderInfo {
            id: "anthropic".into(),
            name: "Anthropic".into(),
            models: vec!["claude-sonnet-4-5".into(), "claude-opus-4".into(), "claude-haiku-4-5".into()],
            base_url: "https://api.anthropic.com/v1".into(),
            openai_compatible: false,
        },
        ProviderInfo {
            id: "google".into(),
            name: "Google Gemini".into(),
            models: vec!["gemini-2.5-pro".into(), "gemini-2.5-flash".into()],
            base_url: "https://generativelanguage.googleapis.com/v1beta".into(),
            openai_compatible: false,
        },
        ProviderInfo {
            id: "deepseek".into(),
            name: "DeepSeek".into(),
            models: vec!["deepseek-chat".into(), "deepseek-reasoner".into()],
            base_url: "https://api.deepseek.com/v1".into(),
            openai_compatible: true,
        },
        ProviderInfo {
            id: "xai".into(),
            name: "xAI".into(),
            models: vec!["grok-3".into(), "grok-3-mini".into()],
            base_url: "https://api.x.ai/v1".into(),
            openai_compatible: true,
        },
        ProviderInfo {
            id: "openrouter".into(),
            name: "OpenRouter".into(),
            models: vec!["openrouter/auto".into(), "anthropic/claude-sonnet-4".into()],
            base_url: "https://openrouter.ai/api/v1".into(),
            openai_compatible: true,
        },
        ProviderInfo {
            id: "qwen".into(),
            name: "Alibaba Qwen / DashScope".into(),
            models: vec!["qwen-plus".into(), "qwen-max".into(), "qwen-turbo".into()],
            base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1".into(),
            openai_compatible: true,
        },
        ProviderInfo {
            id: "moonshot".into(),
            name: "Moonshot / Kimi".into(),
            models: vec!["moonshot-v1-128k".into(), "moonshot-v1-32k".into(), "kimi-k2".into()],
            base_url: "https://api.moonshot.cn/v1".into(),
            openai_compatible: true,
        },
        ProviderInfo {
            id: "zhipu".into(),
            name: "Zhipu GLM".into(),
            models: vec!["glm-4.5".into(), "glm-4-flash".into()],
            base_url: "https://open.bigmodel.cn/api/paas/v4".into(),
            openai_compatible: true,
        },
        ProviderInfo {
            id: "ollama".into(),
            name: "Ollama (local)".into(),
            models: vec!["llama3.2".into(), "qwen2.5-coder".into(), "deepseek-r1".into()],
            base_url: "http://127.0.0.1:11434/v1".into(),
            openai_compatible: true,
        },
        ProviderInfo {
            id: "custom".into(),
            name: "Custom OpenAI-compatible".into(),
            models: vec!["custom-model".into()],
            base_url: "http://127.0.0.1:8000/v1".into(),
            openai_compatible: true,
        },
    ]
}

#[tauri::command]
pub fn list_ai_providers() -> Vec<ProviderInfo> {
    builtin_providers()
}

#[tauri::command]
pub fn set_provider_api_key(provider: String, key: String) -> Result<(), String> {
    match save_api_key(&provider, &key) {
        Ok(()) => Ok(()),
        Err(_) => save_api_key_fallback(&provider, &key),
    }
}

#[tauri::command]
pub fn has_provider_api_key(provider: String) -> Result<bool, String> {
    Ok(get_api_key(&provider)?.is_some())
}

#[tauri::command]
pub fn clear_provider_api_key(provider: String) -> Result<(), String> {
    delete_api_key(&provider)
}

#[derive(Debug, Deserialize)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Deserialize)]
pub struct ChatRequest {
    pub provider: String,
    pub model: String,
    pub messages: Vec<ChatMessage>,
    pub stream_id: String,
    pub base_url_override: Option<String>,
}

#[derive(Clone, Serialize)]
struct StreamChunk {
    id: String,
    delta: String,
    done: bool,
    error: Option<String>,
}

fn provider_base(provider: &str, override_url: &Option<String>) -> Result<(String, bool), String> {
    if let Some(u) = override_url {
        return Ok((u.trim_end_matches('/').to_string(), true));
    }
    let p = builtin_providers()
        .into_iter()
        .find(|p| p.id == provider)
        .ok_or_else(|| format!("unknown provider: {provider}"))?;
    Ok((p.base_url, p.openai_compatible))
}

#[tauri::command]
pub async fn ai_chat_stream(app: AppHandle, req: ChatRequest) -> Result<(), String> {
    let (base, openai_compat) = provider_base(&req.provider, &req.base_url_override)?;
    let api_key = get_api_key(&req.provider)?.unwrap_or_default();

    if req.provider != "ollama" && api_key.is_empty() && req.provider != "custom" {
        let _ = app.emit(
            "ai-stream",
            StreamChunk {
                id: req.stream_id.clone(),
                delta: String::new(),
                done: true,
                error: Some(format!("API key not set for provider '{}'", req.provider)),
            },
        );
        return Ok(());
    }

    let client = reqwest::Client::new();

    if req.provider == "anthropic" {
        return stream_anthropic(&app, &client, &base, &api_key, &req).await;
    }
    if req.provider == "google" {
        return stream_google(&app, &client, &base, &api_key, &req).await;
    }
    let _ = openai_compat;
    stream_openai_compat(&app, &client, &base, &api_key, &req).await
}

async fn stream_openai_compat(
    app: &AppHandle,
    client: &reqwest::Client,
    base: &str,
    api_key: &str,
    req: &ChatRequest,
) -> Result<(), String> {
    let url = format!("{}/chat/completions", base.trim_end_matches('/'));
    let body = json!({
        "model": req.model,
        "stream": true,
        "messages": req.messages.iter().map(|m| json!({"role": m.role, "content": m.content})).collect::<Vec<_>>(),
    });
    let mut builder = client.post(&url).json(&body);
    if !api_key.is_empty() {
        builder = builder.bearer_auth(api_key);
    }
    let res = builder.send().await.map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        let status = res.status();
        let text = res.text().await.unwrap_or_default();
        let _ = app.emit(
            "ai-stream",
            StreamChunk {
                id: req.stream_id.clone(),
                delta: String::new(),
                done: true,
                error: Some(format!("HTTP {status}: {text}")),
            },
        );
        return Ok(());
    }
    let mut stream = res.bytes_stream();
    let mut buffer = String::new();
    while let Some(item) = stream.next().await {
        let chunk = item.map_err(|e| e.to_string())?;
        buffer.push_str(&String::from_utf8_lossy(&chunk));
        while let Some(pos) = buffer.find('\n') {
            let line = buffer[..pos].trim_end_matches('\r').to_string();
            buffer = buffer[pos + 1..].to_string();
            if !line.starts_with("data:") {
                continue;
            }
            let data = line[5..].trim();
            if data == "[DONE]" {
                let _ = app.emit(
                    "ai-stream",
                    StreamChunk {
                        id: req.stream_id.clone(),
                        delta: String::new(),
                        done: true,
                        error: None,
                    },
                );
                return Ok(());
            }
            if let Ok(v) = serde_json::from_str::<Value>(data) {
                if let Some(delta) = v["choices"][0]["delta"]["content"].as_str() {
                    let _ = app.emit(
                        "ai-stream",
                        StreamChunk {
                            id: req.stream_id.clone(),
                            delta: delta.to_string(),
                            done: false,
                            error: None,
                        },
                    );
                }
            }
        }
    }
    let _ = app.emit(
        "ai-stream",
        StreamChunk {
            id: req.stream_id.clone(),
            delta: String::new(),
            done: true,
            error: None,
        },
    );
    Ok(())
}

async fn stream_anthropic(
    app: &AppHandle,
    client: &reqwest::Client,
    base: &str,
    api_key: &str,
    req: &ChatRequest,
) -> Result<(), String> {
    let url = format!("{}/messages", base.trim_end_matches('/'));
    let system = req
        .messages
        .iter()
        .find(|m| m.role == "system")
        .map(|m| m.content.clone())
        .unwrap_or_default();
    let messages: Vec<Value> = req
        .messages
        .iter()
        .filter(|m| m.role != "system")
        .map(|m| json!({"role": m.role, "content": m.content}))
        .collect();
    let body = json!({
        "model": req.model,
        "max_tokens": 4096,
        "stream": true,
        "system": system,
        "messages": messages,
    });
    let res = client
        .post(&url)
        .header("x-api-key", api_key)
        .header("anthropic-version", "2023-06-01")
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        let status = res.status();
        let text = res.text().await.unwrap_or_default();
        let _ = app.emit(
            "ai-stream",
            StreamChunk {
                id: req.stream_id.clone(),
                delta: String::new(),
                done: true,
                error: Some(format!("HTTP {status}: {text}")),
            },
        );
        return Ok(());
    }
    let mut stream = res.bytes_stream();
    let mut buffer = String::new();
    while let Some(item) = stream.next().await {
        let chunk = item.map_err(|e| e.to_string())?;
        buffer.push_str(&String::from_utf8_lossy(&chunk));
        while let Some(pos) = buffer.find('\n') {
            let line = buffer[..pos].trim_end_matches('\r').to_string();
            buffer = buffer[pos + 1..].to_string();
            if !line.starts_with("data:") {
                continue;
            }
            let data = line[5..].trim();
            if let Ok(v) = serde_json::from_str::<Value>(data) {
                if v["type"] == "content_block_delta" {
                    if let Some(delta) = v["delta"]["text"].as_str() {
                        let _ = app.emit(
                            "ai-stream",
                            StreamChunk {
                                id: req.stream_id.clone(),
                                delta: delta.to_string(),
                                done: false,
                                error: None,
                            },
                        );
                    }
                } else if v["type"] == "message_stop" {
                    let _ = app.emit(
                        "ai-stream",
                        StreamChunk {
                            id: req.stream_id.clone(),
                            delta: String::new(),
                            done: true,
                            error: None,
                        },
                    );
                    return Ok(());
                }
            }
        }
    }
    let _ = app.emit(
        "ai-stream",
        StreamChunk {
            id: req.stream_id.clone(),
            delta: String::new(),
            done: true,
            error: None,
        },
    );
    Ok(())
}

async fn stream_google(
    app: &AppHandle,
    client: &reqwest::Client,
    base: &str,
    api_key: &str,
    req: &ChatRequest,
) -> Result<(), String> {
    let url = format!(
        "{}/models/{}:streamGenerateContent?alt=sse&key={}",
        base.trim_end_matches('/'),
        req.model,
        api_key
    );
    let contents: Vec<Value> = req
        .messages
        .iter()
        .filter(|m| m.role != "system")
        .map(|m| {
            let role = if m.role == "assistant" { "model" } else { "user" };
            json!({"role": role, "parts": [{"text": m.content}]})
        })
        .collect();
    let body = json!({ "contents": contents });
    let res = client
        .post(&url)
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        let status = res.status();
        let text = res.text().await.unwrap_or_default();
        let _ = app.emit(
            "ai-stream",
            StreamChunk {
                id: req.stream_id.clone(),
                delta: String::new(),
                done: true,
                error: Some(format!("HTTP {status}: {text}")),
            },
        );
        return Ok(());
    }
    let mut stream = res.bytes_stream();
    let mut buffer = String::new();
    while let Some(item) = stream.next().await {
        let chunk = item.map_err(|e| e.to_string())?;
        buffer.push_str(&String::from_utf8_lossy(&chunk));
        while let Some(pos) = buffer.find('\n') {
            let line = buffer[..pos].trim_end_matches('\r').to_string();
            buffer = buffer[pos + 1..].to_string();
            if !line.starts_with("data:") {
                continue;
            }
            let data = line[5..].trim();
            if let Ok(v) = serde_json::from_str::<Value>(data) {
                if let Some(delta) = v["candidates"][0]["content"]["parts"][0]["text"].as_str() {
                    let _ = app.emit(
                        "ai-stream",
                        StreamChunk {
                            id: req.stream_id.clone(),
                            delta: delta.to_string(),
                            done: false,
                            error: None,
                        },
                    );
                }
            }
        }
    }
    let _ = app.emit(
        "ai-stream",
        StreamChunk {
            id: req.stream_id.clone(),
            delta: String::new(),
            done: true,
            error: None,
        },
    );
    Ok(())
}
