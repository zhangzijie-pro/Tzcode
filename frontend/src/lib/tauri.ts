import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'

export const isTauri = () =>
  typeof window !== 'undefined' && !!(window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__

export async function api<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) {
    return mockInvoke<T>(cmd, args)
  }
  return invoke<T>(cmd, args)
}

export async function onEvent<T>(event: string, handler: (payload: T) => void): Promise<UnlistenFn> {
  if (!isTauri()) {
    return () => {}
  }
  return listen<T>(event, (e) => handler(e.payload))
}

const previewSettings = {
  theme: 'tzcode-glass',
  sidebar_visible: true,
  ai_panel_visible: true,
  terminal_visible: true,
  font_size: 14,
}
const previewAgents = [
  { id: '1', name: 'Architect', role: 'architect', provider: 'openai', model: 'gpt-4o-mini', system_prompt: '', enabled: true, color: '#7aa2f7' },
  { id: '2', name: 'Coder', role: 'coder', provider: 'deepseek', model: 'deepseek-chat', system_prompt: '', enabled: true, color: '#9ece6a' },
]
const previewFiles = new Map([
  ['README.md', '# Tzcode\n\nSample file in the browser preview.\n'],
  ['frontend/src/App.tsx', 'export default function App() {\n  return <div>Tzcode</div>\n}\n'],
  ['frontend/src/main.tsx', 'import App from "./App"\n'],
  ['src-tauri/src/main.rs', 'fn main() {\n    println!("Hello from Tzcode");\n}\n'],
  ['docs/启动说明.md', '# 启动说明\n\nRun the Tzcode desktop app to open local files.\n'],
  ['docs/环境配置说明.md', '# 环境配置说明\n'],
])
const previewDirectories = new Set(['frontend', 'frontend/src', 'src-tauri', 'src-tauri/src', 'docs'])
const head = '# Tzcode\n\nHEAD version\n'
const preview = {
  settings: previewSettings as Record<string, unknown>,
  agents: { agents: previewAgents } as Record<string, unknown>,
  remote: { targets: [] },
  chats: { sessions: [] as unknown[], active_id: null as string | null },
  extension: false,
  branch: 'feat/cursor-like-ide',
  status: 'changed',
  index: head,
}

function languageFor(path: string) {
  if (path.endsWith('.rs')) return 'rust'
  if (/\.tsx?$/.test(path)) return 'typescript'
  return path.endsWith('.md') ? 'markdown' : 'plaintext'
}

/** In-memory data for the browser preview. */
async function mockInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const workspace = (window as Window & { __TZ_MOCK_ROOT__?: string }).__TZ_MOCK_ROOT__ || '/workspace/Tzcode'
  const absolute = String(args?.path ?? '')
  const relative = (path: string) => path === workspace ? '' : path.replace(workspace + '/', '')
  const path = relative(absolute)
  const tree = (base: string, depth: number): unknown[] => {
    const prefix = base ? base + '/' : ''
    return [...previewDirectories, ...previewFiles.keys()]
      .filter((item) => item.startsWith(prefix) && item !== base && !item.slice(prefix.length).includes('/'))
      .map((item) => ({
        name: item.slice(prefix.length),
        path: workspace + '/' + item,
        is_dir: previewDirectories.has(item),
        children: previewDirectories.has(item) && depth > 1 ? tree(item, depth - 1) : null,
      }))
  }
  switch (cmd) {
    case 'load_settings':
      return { last_workspace: workspace, ...preview.settings } as T
    case 'save_settings':
      preview.settings = args?.settings as typeof preview.settings
      break
    case 'list_themes':
      return ['tzcode-glass', 'mono-dark', 'mono-light', 'custom', 'cursor-dark', 'cursor-light', 'tokyo-night', 'dracula', 'github-dark', 'github-light'] as T
    case 'list_ai_providers':
      return [
        { id: 'openai', name: 'OpenAI', models: ['gpt-4o-mini'] },
        { id: 'deepseek', name: 'DeepSeek', models: ['deepseek-chat'] },
        { id: 'ollama', name: 'Ollama', models: ['llama3.2'] },
      ] as T
    case 'load_agents':
      return preview.agents as T
    case 'save_agents':
      preview.agents = args?.agents as typeof preview.agents
      break
    case 'read_dir_tree':
      return tree(relative(String(args?.root)), Number(args?.depth ?? 2)) as T
    case 'read_text_file':
      if (!previewFiles.has(path)) throw new Error('File does not exist in the preview')
      return { path: absolute, content: previewFiles.get(path), language: languageFor(path) } as T
    case 'detect_file_language':
      return languageFor(path) as T
    case 'list_editor_languages':
      return ['plaintext', 'typescript', 'javascript', 'rust', 'python', 'json', 'markdown', 'html', 'css', 'toml', 'yaml', 'shell'] as T
    case 'git_status':
      return {
        branch: preview.branch, is_repo: true, workdir: workspace,
        entries: preview.status ? [{ path: 'README.md', status: 'M', staged: preview.status === 'staged' }] : [],
      } as T
    case 'git_log':
      return [{ id: 'abc1234', summary: 'Example commit', author: 'Tzcode', time: Date.now() / 1000 }] as T
    case 'git_branches':
      return ['feat/cursor-like-ide', 'main'] as T
    case 'git_stage':
    case 'git_stage_all':
      preview.status = 'staged'
      preview.index = previewFiles.get('README.md') ?? ''
      break
    case 'git_unstage':
      preview.status = 'changed'
      preview.index = head
      break
    case 'git_checkout':
      preview.branch = String(args?.branch)
      break
    case 'git_commit':
      preview.status = ''
      return 'Committed in browser preview' as T
    case 'git_file_at_head':
      return head as T
    case 'git_file_at_index':
      return preview.index as T
    case 'find_files_by_name': {
      const pattern = String(args?.pattern ?? '').toLowerCase()
      return [...previewFiles.keys()].filter((item) => item.toLowerCase().includes(pattern))
        .map((item) => workspace + '/' + item) as T
    }
    case 'create_file':
    case 'write_text_file':
      if (cmd === 'create_file' && previewFiles.has(path)) throw new Error('File already exists')
      previewFiles.set(path, String(args?.content ?? ''))
      break
    case 'create_directory':
      previewDirectories.add(path)
      break
    case 'delete_path':
    case 'rename_path': {
      const from = cmd === 'rename_path' ? relative(String(args?.from)) : path
      const to = cmd === 'rename_path' ? relative(String(args?.to)) : ''
      const matches = (item: string) => item === from || item.startsWith(from + '/')
      if (to && (previewFiles.has(to) || previewDirectories.has(to))) throw new Error('Name already exists')
      for (const item of [...previewDirectories].filter(matches)) {
        previewDirectories.delete(item)
        if (to) previewDirectories.add(to + item.slice(from.length))
      }
      for (const [item, content] of [...previewFiles].filter(([item]) => matches(item))) {
        previewFiles.delete(item)
        if (to) previewFiles.set(to + item.slice(from.length), content)
      }
      break
    }
    case 'search_workspace': {
      const query = String(args?.query ?? '').toLowerCase()
      return [...previewFiles].flatMap(([item, content]) => content.split('\n').flatMap((text, i) =>
        text.toLowerCase().includes(query) ? [{ path: workspace + '/' + item, line: i + 1, text }] : [])) as T
    }
    case 'ensure_sample_extension':
      preview.extension = true
      return '/preview/extensions/sample-hello' as T
    case 'list_extensions':
      return (preview.extension ? [{
        root: '/preview/extensions/sample-hello',
        manifest: { id: 'sample-hello', name: 'Sample Hello', version: '0.1.0', description: 'Example Tzcode extension.' },
        script: `export function activate(api) {
          api.registerCommand('sample.hello', () => api.notify('Hello from Sample Hello extension!'));
        }`,
      }] : []) as T
    case 'load_remote_targets':
      return preview.remote as T
    case 'save_remote_targets':
      preview.remote = args?.targets as typeof preview.remote
      break
    case 'parse_agent_edits':
      return [] as T
    case 'load_chat_store':
      return preview.chats as T
    case 'save_chat_store':
      preview.chats = args?.store as typeof preview.chats
      break
    case 'create_chat_session': {
      const now = Date.now() / 1000
      const session = {
        id: crypto.randomUUID(), title: String(args?.title || 'Chat'), mode: String(args?.mode || 'group'),
        agent_ids: args?.agentIds, turn_order: args?.turnOrder || args?.agentIds, messages: [],
        created_at: now, updated_at: now,
      }
      preview.chats = { sessions: [session, ...preview.chats.sessions], active_id: session.id }
      return session as T
    }
    case 'open_folder_dialog':
      return workspace as T
    default:
      throw new Error(`${cmd} is available in the desktop app`)
  }
  return undefined as T
}
