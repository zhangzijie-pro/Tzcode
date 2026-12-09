# Tzcode

**English:** Open-source, cross-platform IDE inspired by Cursor / VS Code, with a Monaco editor, PTY terminal, Git, search, extensions foundation, and a multi-agent AI side panel. Default look is **Tzcode Glass** (origami palette + frosted glass).

**中文：** 开源跨平台 IDE，布局接近 Cursor / VS Code：左侧活动栏与侧栏、中间 Monaco 编辑器、右侧多智能体 AI、底部系统终端。默认主题为折纸配色 + 液态玻璃。

![Tzcode Glass layout](./docs/screenshots/v3_glass_single_row.png)

## 界面布局

| 区域 | 内容 |
|------|------|
| 顶部单行栏 | Traffic lights、小折纸 Logo、菜单（File…Help）、居中命令搜索、AI 开关 |
| 左侧 | 活动栏：资源管理器 / 搜索 / Git / 扩展 / Remote；底部 Settings 与 AI |
| 中间 | Monaco：多标签、语法高亮、未保存标记、Ctrl+S、AI Diff |
| 右侧 | AI 面板（可隐藏）：会话、群聊、persona、发送一轮、提案 Diff |
| 底部 | xterm.js + 系统 PTY 终端（可多开标签） |
| 状态栏 | 状态消息、工作区路径、语言模式、版本 |

软件内**不**显示大 LOGO 水印；仅标题栏小图标。

## 功能特性

- **编辑器**：打开文件夹、读写文件、标签关闭（未保存确认）、语言检测与手动切换、Undo/Redo/Select All 走 Monaco
- **资源管理器**：新建文件/文件夹、重命名、删除、右键菜单、刷新
- **搜索**：工作区内容搜索；**Go to File**（`Ctrl+P`）按文件名打开（`find_files_by_name`）
- **Git**：状态、暂存/取消暂存、Stage All、Commit Staged / Commit All、文件 Diff、分支切换、历史
- **终端**：真实 shell PTY；新建 / 关闭标签；显示/隐藏
- **AI 多智能体**：
  - 单模型会话或群聊（按 turn order 轮流回复，共享 transcript）
  - 同一模型可用不同 system prompt 复制为多个 Agent（persona）
  - 发送一轮；菜单 **Run > Run Multi-Agent Round** 会打开 AI 面板并触发一轮（需已有输入）
  - 解析 ` ```path:file ` 围栏提案，在编辑器中 Diff / Apply
- **模型接入**（诚实边界）：
  - 内置 HTTP：`api`（OpenAI / Anthropic / DeepSeek / xAI / …）
  - 任意 OpenAI 兼容端点：`openai_compatible` + base URL
  - 本地 CLI：`cli`（例如 `codex exec "{{prompt}}"`）
  - **Grok Bot / WorkBuddy 没有已验证的公开 API**；请用兼容端点或自备 CLI 包装
- **主题**：Tzcode Glass / Mono / Dark / Light 等；Settings 可调强调色、渐变、玻璃透明度与模糊、背景
- **扩展 / Remote**：本地扩展包加载与 sample；SSH 目标保存与连通性探测（完整远程 FS/PTY 在路线图）

## 技术栈

- **桌面壳**：Tauri 2.13（Rust）
- **前端**：Vite + React + TypeScript + Zustand
- **编辑器 / 终端**：Monaco Editor、xterm.js
- **Git**：git2 + git CLI
- **许可**：MIT

## 目录结构

```
Tzcode/
  frontend/          # React UI
  src-tauri/         # Rust 后端与 Tauri 配置
  extensions/        # 可选本地扩展
  docs/              # 中文说明、截图、Agent 接入说明
  LICENSE
  README.md
```

## 快速开始

详见：

- [环境配置说明](./docs/环境配置说明.md)
- [启动说明](./docs/启动说明.md)
- [Agent 后端说明](./docs/AGENT_BACKENDS.md)

```bash
cd frontend && npm install
cd ../src-tauri && cargo tauri dev
```

> **注意（Tauri 2）：** `beforeDevCommand` / `beforeBuildCommand` 已配置 `cwd: "../frontend"`。请始终在  
> `…/Tzcode/src-tauri` 下运行 `cargo tauri dev`，且保证 `frontend` 与 `src-tauri` **同级**。

仅预览前端（浏览器 mock，无真实 PTY / 对话框）：

```bash
cd frontend && npm run build && npm run preview -- --host 127.0.0.1 --port 4173
```

## 截图

| 说明 | 文件 |
|------|------|
| 单行顶栏 + Glass | [v3_glass_single_row.png](./docs/screenshots/v3_glass_single_row.png) |
| AI 会话 | [v3_ai_sessions.png](./docs/screenshots/v3_ai_sessions.png) |
| 命令面板 | [v3_command_palette.png](./docs/screenshots/v3_command_palette.png) |
| 主题设置 | [v3_theme_settings.png](./docs/screenshots/v3_theme_settings.png) |
| 隐藏 AI 面板 | [v3_ai_hidden_final.png](./docs/screenshots/v3_ai_hidden_final.png) |

## 路线图 / 已知限制

- Remote：目前仅为 SSH 目标与探测；完整远程文件系统与远程 PTY 未完成（见 `docs/REMOTE_ROADMAP.md`）
- 群聊回复目前按 agent **顺序整段写入**（非 token 级流式 UI）；底层 `ai_chat_stream` 已支持流事件
- 玻璃质感仍可继续贴近设计稿加强
- 编译需要较新的 Rust（建议 **≥ 1.92** stable，配合 Tauri 2.13）；过旧的 rustc 可能无法通过 gtk 等依赖编译
- 浏览器 `vite preview` 使用 mock API，不能代替 `cargo tauri dev`

## 贡献与许可

- 贡献：[CONTRIBUTING.md](./CONTRIBUTING.md)
- 变更：[CHANGELOG.md](./CHANGELOG.md)
- 许可：[MIT](./LICENSE)
