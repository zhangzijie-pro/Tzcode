import { create } from 'zustand'
import type { editor as MonacoEditor } from 'monaco-editor'
import { api } from '../lib/tauri'
import { useAppStore } from './appStore'

export interface OpenTab {
  path: string
  name: string
  content: string
  originalContent: string
  language: string
  dirty: boolean
  viewMode: 'edit' | 'diff'
  diffOriginal?: string
  diffModified?: string
  diffReadOnly?: boolean
  previewOnly?: boolean
  revealLine?: number
}

interface EditorState {
  tabs: OpenTab[]
  activePath: string | null
  languages: string[]
  monaco: MonacoEditor.IStandaloneCodeEditor | null
  setMonaco: (ed: MonacoEditor.IStandaloneCodeEditor | null) => void
  monacoAction: (actionId: string) => void
  openFile: (path: string, line?: number) => Promise<boolean>
  remapTabs: (from: string, to?: string) => void
  setActive: (path: string) => void
  closeTab: (path: string, force?: boolean) => boolean
  updateContent: (path: string, content: string) => void
  setLanguage: (path: string, language: string) => void
  saveActive: () => Promise<void>
  savePath: (path: string) => Promise<void>
  showDiff: (path: string, original: string, modified: string, readOnly?: boolean) => void
  applyDiff: (path: string) => Promise<void>
  dismissDiff: (path: string) => void
  loadLanguages: () => Promise<void>
}

function basename(path: string) {
  return path.split(/[/\\]/).pop() || path
}

const setStatus = (message: string) => useAppStore.getState().setStatus(message)
const pendingWrites = new Map<string, Promise<void>>()

async function write(path: string, content: string) {
  const pending = pendingWrites.get(path)
  const current = (pending?.catch(() => {}) ?? Promise.resolve())
    .then(() => api<void>('write_text_file', { path, content }))
  pendingWrites.set(path, current)
  try {
    await current
  } finally {
    if (pendingWrites.get(path) === current) pendingWrites.delete(path)
  }
}

export const useEditorStore = create<EditorState>((set, get) => ({
  tabs: [],
  activePath: null,
  languages: [],
  monaco: null,
  setMonaco: (monaco) => set({ monaco }),
  monacoAction: (actionId) => {
    const ed = get().monaco
    if (!ed) return
    ed.focus()
    ed.trigger('tzcode-menu', actionId, null)
  },
  loadLanguages: async () => {
    try {
      set({ languages: await api<string[]>('list_editor_languages') })
    } catch (error) {
      setStatus(`Could not load languages: ${error}`)
    }
  },
  openFile: async (path, line) => {
    const open = get().tabs.find((tab) => tab.path === path)
    if (open && !open.previewOnly) {
      set((state) => ({
        activePath: path,
        tabs: state.tabs.map((tab) => tab.path === path
          ? { ...tab, revealLine: line, ...(line ? { viewMode: 'edit' as const } : {}) }
          : tab),
      }))
      return true
    }
    try {
      const file = await api<{ path: string; content: string; language: string }>('read_text_file', { path })
      const tab: OpenTab = {
        ...file, name: basename(file.path), originalContent: file.content, dirty: false, viewMode: 'edit', revealLine: line,
      }
      set((state) => {
        const existing = state.tabs.find((item) => item.path === file.path)
        const updated = existing && !existing.previewOnly ? { ...existing, revealLine: line } : tab
        return {
          tabs: existing ? state.tabs.map((item) => item.path === file.path ? updated : item) : [...state.tabs, tab],
          activePath: file.path,
        }
      })
      return true
    } catch (error) {
      setStatus(`Could not open ${basename(path)}: ${error}`)
      return false
    }
  },
  remapTabs: (from, to) => {
    const normalize = (path: string) => path.replaceAll('\\', '/')
    const root = normalize(from)
    const matches = (path: string) => normalize(path) === root || normalize(path).startsWith(root + '/')
    const remap = (path: string) => to + path.slice(from.length)
    if (!to) {
      for (const tab of get().tabs) if (matches(tab.path)) get().closeTab(tab.path, true)
      return
    }
    set(({ tabs, activePath }) => ({
      tabs: tabs.map((tab) => matches(tab.path) ? { ...tab, path: remap(tab.path), name: basename(remap(tab.path)) } : tab),
      activePath: activePath && matches(activePath) ? remap(activePath) : activePath,
    }))
  },
  setActive: (path) => set({ activePath: path }),
  closeTab: (path, force = false) => {
    const tab = get().tabs.find((t) => t.path === path)
    if (tab?.dirty && !force) {
      const ok = window.confirm(`${tab.name} has unsaved changes. Close anyway?`)
      if (!ok) return false
    }
    set((s) => {
      const tabs = s.tabs.filter((t) => t.path !== path)
      const activePath =
        s.activePath === path ? tabs[tabs.length - 1]?.path ?? null : s.activePath
      return { tabs, activePath }
    })
    return true
  },
  updateContent: (path, content) =>
    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.path === path
          ? { ...t, content, dirty: content !== t.originalContent }
          : t,
      ),
    })),
  setLanguage: (path, language) =>
    set((s) => ({
      tabs: s.tabs.map((t) => (t.path === path ? { ...t, language } : t)),
    })),
  savePath: async (path) => {
    const tab = get().tabs.find((t) => t.path === path)
    if (!tab || tab.viewMode !== 'edit') return
    try {
      await write(path, tab.content)
      set((state) => ({
        tabs: state.tabs.map((t) =>
          t.path === path ? { ...t, originalContent: tab.content, dirty: t.content !== tab.content } : t,
        ),
      }))
      setStatus(`Saved ${tab.name}`)
    } catch (error) {
      setStatus(`Could not save ${tab.name}: ${error}`)
    }
  },
  saveActive: async () => {
    const path = get().activePath
    if (path) await get().savePath(path)
  },
  showDiff: (path, original, modified, readOnly = false) => {
    const preview = {
      viewMode: 'diff' as const, diffOriginal: original, diffModified: modified, diffReadOnly: readOnly,
    }
    set((state) => ({
      tabs: state.tabs.some((tab) => tab.path === path)
        ? state.tabs.map((tab) => tab.path === path ? { ...tab, ...preview } : tab)
        : [...state.tabs, {
          path, name: basename(path), content: readOnly ? modified : original,
          originalContent: readOnly ? modified : original, language: 'plaintext',
          dirty: false, previewOnly: true, ...preview,
        }],
      activePath: path,
    }))
    void api<string>('detect_file_language', { path, content: modified }).then((language) => {
      set((state) => ({
        tabs: state.tabs.map((tab) => tab.path === path && tab.previewOnly ? { ...tab, language } : tab),
      }))
    }).catch(() => {})
  },
  applyDiff: async (path) => {
    const tab = get().tabs.find((t) => t.path === path)
    const content = tab?.diffModified
    if (!tab || tab.diffReadOnly || content === undefined || pendingWrites.has(path)) return
    if (tab.dirty && !window.confirm(`Replace unsaved edits in ${tab.name}?`)) return
    try {
      await write(path, content)
      set((state) => ({
        tabs: state.tabs.map((t) =>
          t.path === path ? {
            ...t, content, originalContent: content, dirty: false, viewMode: 'edit',
            diffOriginal: undefined, diffModified: undefined, diffReadOnly: false, previewOnly: false,
          } : t,
        ),
      }))
      setStatus(`Applied changes to ${tab.name}`)
    } catch (error) {
      setStatus(`Could not apply changes: ${error}`)
    }
  },
  dismissDiff: (path) => {
    if (get().tabs.find((tab) => tab.path === path)?.previewOnly) {
      get().closeTab(path)
      return
    }
    set((state) => ({
      tabs: state.tabs.map((tab) => tab.path === path
        ? { ...tab, viewMode: 'edit', diffOriginal: undefined, diffModified: undefined, diffReadOnly: false }
        : tab),
    }))
  },
}))
