import { useEffect, useState } from 'react'
import { api, isTauri } from '../../lib/tauri'
import { useAppStore, defaultThemeCustom, type ThemeCustom } from '../../stores/appStore'

interface Provider {
  id: string
  name: string
  models: string[]
}

const gradients = [
  { key: 'gradient_a', label: 'Gradient A', alpha: 0.45, fallback: '#a78bfa' },
  { key: 'gradient_b', label: 'Gradient B', alpha: 0.32, fallback: '#2dd4bf' },
  { key: 'gradient_c', label: 'Gradient C', alpha: 0.22, fallback: '#fb923c' },
  { key: 'gradient_d', label: 'Gradient D', alpha: 0.28, fallback: '#38bdf8' },
] as const

function colorHex(color: string, fallback: string) {
  if (/^#[\da-f]{6}$/i.test(color)) return color
  const rgb = color.match(/^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/)
  return rgb ? '#' + rgb.slice(1).map((part) => Number(part).toString(16).padStart(2, '0')).join('') : fallback
}

export function SettingsPanel() {
  const settings = useAppStore((s) => s.settings)
  const setTheme = useAppStore((s) => s.setTheme)
  const saveSettings = useAppStore((s) => s.saveSettings)
  const setStatus = useAppStore((s) => s.setStatus)
  const [themes, setThemes] = useState<string[]>([])
  const [providers, setProviders] = useState<Provider[]>([])
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [keys, setKeys] = useState<Record<string, string>>({})
  const custom = { ...defaultThemeCustom, ...(settings.theme_custom || {}) }

  useEffect(() => {
    void api<string[]>('list_themes').then(setThemes).catch((error) => setStatus(`Could not load themes: ${error}`))
    void api<Provider[]>('list_ai_providers').then(setProviders).catch((error) => setStatus(`Could not load providers: ${error}`))
  }, [setStatus])

  const saveKey = async (provider: string) => {
    const key = keys[provider]?.trim()
    if (!key || savingKey || !isTauri()) return
    setSavingKey(provider)
    try {
      await api('set_provider_api_key', { provider, key })
      setStatus(`Saved API key for ${provider}`)
      setKeys((current) => ({ ...current, [provider]: '' }))
    } catch (error) {
      setStatus(`Could not save API key: ${error}`)
    } finally {
      setSavingKey(null)
    }
  }

  const patchCustom = (partial: Partial<ThemeCustom>) => {
    void saveSettings({
      theme: settings.theme === 'tzcode-glass' ? 'tzcode-glass' : 'custom',
      theme_custom: { ...custom, ...partial },
    })
  }

  return (
    <div className="sidebar-panel">
      <div className="sidebar-header"><span>SETTINGS</span></div>
      <div className="section-title">Theme preset</div>
      <select value={settings.theme} onChange={(e) => void setTheme(e.target.value)}>
        {Array.from(new Set([settings.theme, ...themes])).map((t) => <option key={t} value={t}>{t}</option>)}
      </select>

      <div className="section-title">Customize colors / glass</div>
      <p className="muted small">Accent, gradients, glass opacity/blur, background. Editing a preset creates a Custom theme.</p>
      <div className="theme-grid">
        <label>Accent<input type="color" value={custom.accent.startsWith('#') ? custom.accent : '#7dd3fc'} onChange={(e) => patchCustom({ accent: e.target.value })} /></label>
        <label>BG base<input type="color" value={custom.bg_base.startsWith('#') ? custom.bg_base : '#0b1024'} onChange={(e) => patchCustom({ bg_base: e.target.value })} /></label>
        <label>Glass opacity<input type="range" min={0.15} max={0.9} step={0.01} value={custom.glass_opacity} onChange={(e) => patchCustom({ glass_opacity: Number(e.target.value) })} /></label>
        <label>Glass blur<input type="range" min={0} max={48} step={1} value={custom.glass_blur} onChange={(e) => patchCustom({ glass_blur: Number(e.target.value) })} /></label>
        {gradients.map(({ key, label, alpha, fallback }) => (
          <label key={key}>{label}
            <input type="color" value={colorHex(custom[key], fallback)} onChange={(event) => {
              const hex = event.target.value
              const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16))
              patchCustom({ [key]: `rgba(${channels.join(', ')}, ${alpha})` })
            }} />
          </label>
        ))}
      </div>
      <button onClick={() => void saveSettings({ theme: 'custom', theme_custom: custom })}>Use as Custom theme</button>

      <div className="section-title">Editor font size</div>
      <input aria-label="Editor font size" type="number" min={8} max={48} defaultValue={settings.font_size}
        onBlur={(event) => {
          const value = Math.min(48, Math.max(8, Math.round(Number(event.target.value) || 14)))
          event.target.value = String(value)
          if (value !== settings.font_size) void saveSettings({ font_size: value })
        }}
        onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
      />
      <label className="check">
        <input type="checkbox" checked={settings.terminal_visible} onChange={(e) => void saveSettings({ terminal_visible: e.target.checked })} />
        Show terminal
      </label>
      <label className="check">
        <input type="checkbox" checked={settings.ai_panel_visible} onChange={(e) => void saveSettings({ ai_panel_visible: e.target.checked })} />
        Show AI panel
      </label>
      <div className="section-title">Custom OpenAI-compatible base URL</div>
      <input
        value={settings.custom_provider_base_url || ''}
        placeholder="http://127.0.0.1:8000/v1"
        onChange={(e) => void saveSettings({ custom_provider_base_url: e.target.value })}
      />
      <div className="section-title">Provider API keys</div>
      <p className="muted small">Local keyring/config only. Never committed.</p>
      {providers.map((p) => (
        <div key={p.id} className="key-row">
          <div>{p.name}</div>
          <input type="password" placeholder="sk-... or leave empty for CLI backends" value={keys[p.id] || ''} onChange={(e) => setKeys({ ...keys, [p.id]: e.target.value })} />
          <button title={isTauri() ? undefined : 'Available in the desktop app'} disabled={!isTauri() || !!savingKey || !keys[p.id]?.trim()} onClick={() => void saveKey(p.id)}>
            {savingKey === p.id ? 'Saving…' : 'Save'}
          </button>
        </div>
      ))}
    </div>
  )
}
