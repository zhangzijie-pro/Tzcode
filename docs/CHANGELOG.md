# Changelog

## 0.4.0 — Wire menus, FS/Git UX, cleanup

- Fix Tauri 2 `beforeDevCommand` / `beforeBuildCommand` with `cwd: "../frontend"` (avoids npm ENOENT when launching from `src-tauri`)
- TitleBar: Monaco Undo/Redo/Select All; Go to File (`Ctrl+P` + `find_files_by_name`); Help About/Docs dialogs; Run Multi-Agent Round opens AI panel and triggers a round
- Explorer: new file/folder, rename, delete, context menu, refresh
- Git: stage / unstage / stage all, commit staged or all, file Diff vs HEAD, branch checkout
- Terminal: multiple tabs (new/close), hide control
- Editor: dirty-tab close confirmation; Monaco editor action bridge
- AI: persona editor (prompt/provider/backend); delete session; menu-triggered round
- Remove legacy `ui/`, `archive/`, `plugin/`, `sh/`, `ini/`, `space/`, `data/`, old `img/`, root `guide.txt` / `set_env.md`, Vite template assets
- Root README rewritten for open-source consumers; startup docs updated
- CI release workflow: install npm under `frontend/`, `projectPath: src-tauri`

## 0.3.0 — Tzcode Glass UI

- Single-row title/menu bar
- Customizable theme colors + mono themes
- Pluggable agent backends: api / openai_compatible / cli
- Multi chat sessions + group chat with personas
- Honest adapters for vendors without public APIs (Grok Bot / WorkBuddy)

## 0.2.0 — Cursor-like IDE rewrite

- Tauri 2.13 + Vite/React/TS + Monaco + multi-agent AI + PTY terminal
