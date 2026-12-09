# Contributing to Tzcode

感谢贡献！

## 开发流程

1. Fork / clone 本仓库
2. 创建分支：`feat/your-topic`
3. 按 `docs/环境配置说明.md` 安装依赖
4. `frontend` 用 Vite；`src-tauri` 用 Tauri 2
5. 提交前至少保证：
   - `cd frontend && npm run build`
   - `cd src-tauri && cargo check`

## 代码约定

- 前端：React 函数组件 + TypeScript + Zustand
- 后端：Tauri commands 放在 `src-tauri/src/commands/`
- API Key 不得写入仓库；使用 keyring / 本地 config
- AI 改文件必须经 Diff + 用户 Apply

## 许可

贡献代码默认以 MIT 许可合入。
