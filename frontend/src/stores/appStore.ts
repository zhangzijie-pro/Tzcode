import { create } from 'zustand'
import { api } from '../lib/tauri'

export type Activity = 'explorer' | 'search' | 'git' | 'extensions' | 'remote' | 'settings'

export interface ThemeCustom {
  accent: string
  gradient_a: string
  gradient_b: string
  gradient_c: string
  gradient_d: string
  glass_opacity: number
  glass_blur: number
  bg_base: string
}

export interface AppSettings {
  theme: string
  sidebar_visible: boolean
  ai_panel_visible: boolean
  terminal_visible: boolean
  font_size: number
  last_workspace?: string | null
  custom_provider_base_url?: string | null
  theme_custom?: ThemeCustom
}

interface AppState {
  settings: AppSettings
  settingsLoaded: boolean
  activity: Activity
  workspaceRoot: string | null
  statusMessage: string
  aiRoundTick: number
  setActivity: (a: Activity) => void
  setStatus: (s: string) => void
  requestAiRound: () => void
  loadSettings: () => Promise<void>
  saveSettings: (partial: Partial<AppSettings>) => Promise<void>
  setTheme: (theme: string) => Promise<void>
  applyThemeVars: (s: AppSettings) => void
  setWorkspace: (root: string | null) => Promise<void>
  openFolder: () => Promise<void>
}

export const defaultThemeCustom: ThemeCustom = {
  accent: '#7dd3fc',
  gradient_a: 'rgba(167, 139, 250, 0.45)',
  gradient_b: 'rgba(45, 212, 191, 0.32)',
  gradient_c: 'rgba(251, 146, 60, 0.22)',
  gradient_d: 'rgba(56, 189, 248, 0.28)',
  glass_opacity: 0.38,
  glass_blur: 28,
  bg_base: '#0b1024',
}

const defaultSettings: AppSettings = {
  theme: 'tzcode-glass',
  sidebar_visible: true,
  ai_panel_visible: true,
  terminal_visible: true,
  font_size: 14,
  last_workspace: null,
  theme_custom: defaultThemeCustom,
}

function applyThemeVars(s: AppSettings) {
  const root = document.documentElement
  root.dataset.theme = s.theme
  const c = { ...defaultThemeCustom, ...(s.theme_custom || {}) }
  root.style.setProperty('--accent', c.accent)
  root.style.setProperty('--user-grad-a', c.gradient_a)
  root.style.setProperty('--user-grad-b', c.gradient_b)
  root.style.setProperty('--user-grad-c', c.gradient_c)
  root.style.setProperty('--user-grad-d', c.gradient_d)
  root.style.setProperty('--glass-opacity', String(c.glass_opacity))
  root.style.setProperty('--glass-blur', `${c.glass_blur}px`)
  root.style.setProperty('--bg-base', c.bg_base)
  const glass = `rgba(20, 24, 45, ${c.glass_opacity})`
  if (s.theme === 'tzcode-glass' || s.theme === 'custom') {
    root.style.setProperty('--glass', glass)
  } else {
    root.style.removeProperty('--glass')
    root.style.removeProperty('--accent')
  }
}

let settingsWrite = Promise.resolve()

function persistSettings(settings: AppSettings) {
  settingsWrite = settingsWrite.then(() => api<void>('save_settings', { settings }))
    .catch((error) => useAppStore.getState().setStatus(`Could not save settings: ${error}`))
  return settingsWrite
}

export const useAppStore = create<AppState>((set, get) => ({
  settings: defaultSettings,
  settingsLoaded: false,
  activity: 'explorer',
  workspaceRoot: null,
  statusMessage: 'Ready',
  aiRoundTick: 0,
  setActivity: (activity) => {
    set({ activity })
    if (!get().settings.sidebar_visible) void get().saveSettings({ sidebar_visible: true })
    requestAnimationFrame(() => {
      if (window.innerWidth <= 760) document.querySelector('.sidebar')?.scrollIntoView({ block: 'nearest' })
      if (activity === 'search') document.querySelector<HTMLInputElement>('.search-input')?.focus()
    })
  },
  setStatus: (statusMessage) => set({ statusMessage }),
  requestAiRound: () => {
    const s = get()
    const settings = { ...s.settings, ai_panel_visible: true }
    set({ settings, aiRoundTick: s.aiRoundTick + 1 })
    void persistSettings(settings)
  },
  applyThemeVars,
  loadSettings: async () => {
    const settings = await api<AppSettings>('load_settings').catch((error) => {
      get().setStatus(`Could not load settings: ${error}`)
      return get().settings
    })
    const merged = {
      ...defaultSettings,
      ...settings,
      theme_custom: { ...defaultThemeCustom, ...(settings.theme_custom || {}) },
    }
    applyThemeVars(merged)
    set({ settings: merged, settingsLoaded: true, workspaceRoot: merged.last_workspace || null })
  },
  saveSettings: async (partial) => {
    const settings = {
      ...get().settings,
      ...partial,
      theme_custom: {
        ...defaultThemeCustom,
        ...(get().settings.theme_custom || {}),
        ...(partial.theme_custom || {}),
      },
    }
    applyThemeVars(settings)
    set({ settings })
    await persistSettings(settings)
  },
  setTheme: async (theme) => {
    await get().saveSettings({ theme })
  },
  setWorkspace: async (root) => {
    set({ workspaceRoot: root })
    await get().saveSettings({ last_workspace: root })
  },
  openFolder: async () => {
    try {
      const path = await api<string | null>('open_folder_dialog')
      if (path) {
        get().setStatus(`Opened ${path}`)
        await get().setWorkspace(path)
        get().setActivity('explorer')
      }
    } catch (error) {
      get().setStatus(`Could not open folder: ${error}`)
    }
  },
}))
