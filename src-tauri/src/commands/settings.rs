use crate::services::config::{read_json, write_json};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThemeCustom {
    pub accent: String,
    pub gradient_a: String,
    pub gradient_b: String,
    pub gradient_c: String,
    pub gradient_d: String,
    pub glass_opacity: f32,
    pub glass_blur: u32,
    pub bg_base: String,
}

impl Default for ThemeCustom {
    fn default() -> Self {
        Self {
            accent: "#7dd3fc".into(),
            gradient_a: "rgba(167, 139, 250, 0.45)".into(),
            gradient_b: "rgba(45, 212, 191, 0.32)".into(),
            gradient_c: "rgba(251, 146, 60, 0.22)".into(),
            gradient_d: "rgba(56, 189, 248, 0.28)".into(),
            glass_opacity: 0.38,
            glass_blur: 28,
            bg_base: "#0b1024".into(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    pub theme: String,
    pub sidebar_visible: bool,
    pub ai_panel_visible: bool,
    pub terminal_visible: bool,
    pub font_size: u32,
    pub last_workspace: Option<String>,
    pub custom_provider_base_url: Option<String>,
    #[serde(default)]
    pub theme_custom: ThemeCustom,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "tzcode-glass".into(),
            sidebar_visible: true,
            ai_panel_visible: true,
            terminal_visible: true,
            font_size: 14,
            last_workspace: None,
            custom_provider_base_url: None,
            theme_custom: ThemeCustom::default(),
        }
    }
}

#[tauri::command]
pub fn load_settings() -> AppSettings {
    read_json("settings.json", AppSettings::default())
}

#[tauri::command]
pub fn save_settings(settings: AppSettings) -> Result<(), String> {
    write_json("settings.json", &settings)
}

#[tauri::command]
pub fn list_themes() -> Vec<&'static str> {
    vec![
        "tzcode-glass",
        "mono-dark",
        "mono-light",
        "custom",
        "cursor-dark",
        "cursor-light",
        "tokyo-night",
        "solarized-dark",
        "solarized-light",
        "dracula",
        "github-dark",
        "github-light",
    ]
}
