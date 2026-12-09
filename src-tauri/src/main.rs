#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod services;

use commands::terminal::TerminalState;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .manage(TerminalState::default())
        .invoke_handler(tauri::generate_handler![
            // fs
            commands::fs_ops::open_folder_dialog,
            commands::fs_ops::read_dir_tree,
            commands::fs_ops::read_text_file,
            commands::fs_ops::write_text_file,
            commands::fs_ops::create_file,
            commands::fs_ops::create_directory,
            commands::fs_ops::delete_path,
            commands::fs_ops::rename_path,
            commands::fs_ops::detect_file_language,
            commands::fs_ops::list_editor_languages,
            // git
            commands::git_ops::git_status,
            commands::git_ops::git_diff_file,
            commands::git_ops::git_log,
            commands::git_ops::git_commit,
            commands::git_ops::git_branches,
            commands::git_ops::git_checkout,
            commands::git_ops::git_stage,
            commands::git_ops::git_unstage,
            commands::git_ops::git_stage_all,
            commands::git_ops::git_file_at_head,
            commands::git_ops::git_file_at_index,
            // search
            commands::search::search_workspace,
            commands::search::find_files_by_name,
            // terminal
            commands::terminal::terminal_create,
            commands::terminal::terminal_write,
            commands::terminal::terminal_resize,
            commands::terminal::terminal_close,
            // ai
            commands::ai::list_ai_providers,
            commands::ai::set_provider_api_key,
            commands::ai::has_provider_api_key,
            commands::ai::clear_provider_api_key,
            commands::ai::ai_chat_stream,
            // agents
            commands::agents::load_agents,
            commands::agents::save_agents,
            commands::agents::parse_agent_edits,
            commands::agents::apply_edit,
            commands::agents::read_for_diff,
            commands::agents::load_chat_store,
            commands::agents::save_chat_store,
            commands::agents::create_chat_session,
            commands::agents::run_cli_agent,
            commands::agents::list_agent_backend_kinds,

            // extensions / remote
            commands::extensions::list_extensions,
            commands::extensions::get_extensions_dir,
            commands::extensions::load_remote_targets,
            commands::extensions::save_remote_targets,
            commands::extensions::test_ssh_remote,
            commands::extensions::ensure_sample_extension,
            // settings
            commands::settings::load_settings,
            commands::settings::save_settings,
            commands::settings::list_themes,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Tzcode");
}
