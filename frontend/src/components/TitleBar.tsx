import { useEffect, useRef, useState } from 'react'
import { Menu, Search } from 'lucide-react'
import { OrigamiLogo } from './OrigamiLogo'
import { useAppStore } from '../stores/appStore'
import { useEditorStore } from '../stores/editorStore'
import { api, isTauri } from '../lib/tauri'

interface Command {
  label: string
  shortcut?: string
  run: () => void | Promise<void>
  disabled?: boolean
}

export function TitleBar() {
  const [open, setOpen] = useState<string | null>(null)
  const [compact, setCompact] = useState(false)
  const [mode, setMode] = useState<'command' | 'file' | null>(null)
  const [query, setQuery] = useState('')
  const [fileHits, setFileHits] = useState<string[]>([])
  const [searching, setSearching] = useState(false)
  const [selected, setSelected] = useState(0)
  const [help, setHelp] = useState<'docs' | 'about' | null>(null)
  const barRef = useRef<HTMLElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const chord = useRef(0)

  const settings = useAppStore((s) => s.settings)
  const workspaceRoot = useAppStore((s) => s.workspaceRoot)
  const { setStatus, saveSettings, setActivity, openFolder, setTheme, requestAiRound } = useAppStore.getState()
  const { saveActive, closeTab, monacoAction, openFile } = useEditorStore.getState()
  const activePath = useEditorStore((s) => s.activePath)
  const editing = useEditorStore((s) => !!s.monaco && s.tabs.some((tab) => tab.path === s.activePath && tab.viewMode === 'edit'))

  const toggleSidebar = () => saveSettings({ sidebar_visible: !useAppStore.getState().settings.sidebar_visible })
  const toggleTerminal = () => saveSettings({ terminal_visible: !useAppStore.getState().settings.terminal_visible })
  const toggleAi = () => saveSettings({ ai_panel_visible: !useAppStore.getState().settings.ai_panel_visible })

  const run = (action: Command['run']) => {
    setOpen(null)
    setCompact(false)
    setMode(null)
    void Promise.resolve().then(action).catch((error) => setStatus(String(error)))
  }

  const winCtrl = async (kind: 'minimize' | 'toggleMaximize' | 'close') => {
    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    const win = getCurrentWindow()
    if (kind === 'minimize') await win.minimize()
    else if (kind === 'toggleMaximize') {
      if (await win.isMaximized()) await win.unmaximize()
      else await win.maximize()
    }
    else if (!useEditorStore.getState().tabs.some((tab) => tab.dirty) ||
      window.confirm('Some files have unsaved changes. Close Tzcode?')) await win.close()
  }

  const openPalette = (next: 'command' | 'file') => {
    setOpen(null)
    setCompact(false)
    setQuery('')
    setSelected(0)
    setFileHits([])
    setMode(next)
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  useEffect(() => {
    const onDoc = (event: MouseEvent) => {
      if (barRef.current?.contains(event.target as Node)) return
      setOpen(null)
      setCompact(false)
    }
    document.addEventListener('pointerdown', onDoc)
    return () => document.removeEventListener('pointerdown', onDoc)
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMode(null)
        setOpen(null)
        setCompact(false)
        setHelp(null)
        return
      }
      if (!(event.ctrlKey || event.metaKey) || event.isComposing || event.defaultPrevented) return
      const key = event.key.toLowerCase()
      if (key === 'k' && !event.altKey && !event.shiftKey && !event.repeat) {
        event.preventDefault()
        event.stopPropagation()
        chord.current = Date.now()
        return
      }
      if (event.repeat) return
      let action: Command['run'] | undefined
      if (key === 'o' && Date.now() - chord.current < 1800) action = openFolder
      if (key === 'p' && !event.altKey) action = () => openPalette(event.shiftKey ? 'command' : 'file')
      if (key === 'f' && event.shiftKey) action = () => setActivity('search')
      if (key === 'i' && event.altKey) action = toggleAi
      if (key === 'b' && !event.altKey) action = toggleSidebar
      if (key === '`') action = toggleTerminal
      if (key === 's' && !event.altKey && !event.shiftKey) action = saveActive
      if (key === 'w' && activePath && !event.altKey && !event.shiftKey) action = () => { closeTab(activePath) }
      chord.current = 0
      if (!action) return
      event.preventDefault()
      event.stopPropagation()
      run(action)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  useEffect(() => {
    if (mode !== 'file' || !workspaceRoot || !query.trim()) return
    let cancelled = false
    const timer = window.setTimeout(async () => {
      try {
        const hits = await api<string[]>('find_files_by_name', { root: workspaceRoot, pattern: query.trim(), maxResults: 80 })
        if (!cancelled) setFileHits(hits)
      } catch (error) {
        if (!cancelled) setStatus(`Go to File failed: ${error}`)
      } finally {
        if (!cancelled) setSearching(false)
      }
    }, 120)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [mode, query, workspaceRoot, setStatus])

  const menus: Record<string, Command[]> = {
    File: [
      { label: 'Open Folder…', shortcut: 'Ctrl+K Ctrl+O', run: openFolder },
      { label: 'Save', shortcut: 'Ctrl+S', disabled: !editing, run: saveActive },
      { label: 'Close Tab', shortcut: 'Ctrl+W', disabled: !activePath, run: () => { if (activePath) closeTab(activePath) } },
      ...(isTauri() ? [{ label: 'Exit', run: () => winCtrl('close') }] : []),
    ],
    Edit: [
      { label: 'Undo', shortcut: 'Ctrl+Z', disabled: !editing, run: () => monacoAction('undo') },
      { label: 'Redo', shortcut: 'Ctrl+Y', disabled: !editing, run: () => monacoAction('redo') },
      { label: 'Find in Files', shortcut: 'Ctrl+Shift+F', run: () => setActivity('search') },
    ],
    Selection: [
      { label: 'Select All', shortcut: 'Ctrl+A', disabled: !editing, run: () => monacoAction('editor.action.selectAll') },
    ],
    View: [
      { label: settings.sidebar_visible ? 'Hide Sidebar' : 'Show Sidebar', shortcut: 'Ctrl+B', run: toggleSidebar },
      { label: settings.ai_panel_visible ? 'Hide AI Panel' : 'Show AI Panel', shortcut: 'Ctrl+Alt+I', run: toggleAi },
      { label: 'Command Palette…', shortcut: 'Ctrl+Shift+P', run: () => openPalette('command') },
      ...[
        ['Tzcode Glass', 'tzcode-glass'], ['Mono Dark', 'mono-dark'], ['Mono Light', 'mono-light'],
        ['Dark', 'cursor-dark'], ['Light', 'cursor-light'],
      ].map(([label, theme]) => ({ label: `Theme: ${label}`, run: () => setTheme(theme) })),
    ],
    Go: [
      { label: 'Go to File…', shortcut: 'Ctrl+P', run: () => openPalette('file') },
      { label: 'Explorer', run: () => setActivity('explorer') },
      { label: 'Source Control', run: () => setActivity('git') },
      { label: 'Extensions', run: () => setActivity('extensions') },
      { label: 'Remote', run: () => setActivity('remote') },
      { label: 'Settings', run: () => setActivity('settings') },
    ],
    Run: [{ label: 'Run Multi-Agent Round', run: requestAiRound }],
    Terminal: [
      { label: settings.terminal_visible ? 'Hide Terminal' : 'Show Terminal', shortcut: 'Ctrl+`', run: toggleTerminal },
    ],
    Help: [
      { label: 'Documentation', run: () => setHelp('docs') },
      { label: 'About Tzcode', run: () => setHelp('about') },
    ],
  }

  const results = mode === 'file'
    ? fileHits.map((path) => ({ label: path, run: async () => { await openFile(path) } }))
    : Object.entries(menus).flatMap(([section, commands]) => commands
      .filter((command) => !command.disabled)
      .map((command) => ({ ...command, label: `${section}: ${command.label}` })))
      .filter((command) => command.label.toLowerCase().includes(query.trim().toLowerCase()))
  const selectedIndex = Math.min(selected, results.length - 1)
  const menuOptions = (section: string) => menus[section].map((item) => (
    <button key={item.label} className="menu-item" disabled={item.disabled} onClick={() => run(item.run)}>
      <span>{item.label}</span>
      {item.shortcut && <kbd>{item.shortcut}</kbd>}
    </button>
  ))

  return (
    <>
      <header className="title-bar" ref={barRef} data-tauri-drag-region>
        <div className="title-left" data-tauri-drag-region>
          {isTauri() && (
            <div className="traffic-lights">
              <button className="tl close" title="Close" onClick={() => run(() => winCtrl('close'))} />
              <button className="tl min" title="Minimize" onClick={() => run(() => winCtrl('minimize'))} />
              <button className="tl max" title="Toggle maximize" onClick={() => run(() => winCtrl('toggleMaximize'))} />
            </div>
          )}
          <div className="brand" data-tauri-drag-region>
            <OrigamiLogo size={16} />
            <span className="brand-name" data-tauri-drag-region>Tzcode</span>
          </div>
          <nav className="menu-bar desktop-menu" aria-label="Application menu">
            {Object.keys(menus).map((section) => (
              <div key={section} className={`menu-root ${open === section ? 'open' : ''}`}>
                <button className="menu-trigger" aria-expanded={open === section}
                  onMouseEnter={() => open && setOpen(section)}
                  onClick={() => setOpen(open === section ? null : section)}
                >
                  {section}
                </button>
                {open === section && <div className="menu-dropdown glass-panel">{menuOptions(section)}</div>}
              </div>
            ))}
          </nav>
          <nav className="menu-bar compact-menu" aria-label="Application menu">
            <div className="menu-root">
              <button className="icon-btn" title="Menu" aria-expanded={compact} onClick={() => {
                setCompact(!compact)
                setOpen(null)
              }}><Menu size={17} /></button>
              {compact && (
                <div className="menu-dropdown glass-panel">
                  {open ? (
                    <>
                      <button className="menu-item" onClick={() => setOpen(null)}>‹ All menus</button>
                      {menuOptions(open)}
                    </>
                  ) : Object.keys(menus).map((section) => (
                    <button key={section} className="menu-item" onClick={() => setOpen(section)}>{section} ›</button>
                  ))}
                </div>
              )}
            </div>
          </nav>
        </div>
        <div className="title-center" data-tauri-drag-region>
          <button className="command-pill" onClick={() => openPalette('command')} title="Command Palette">
            <Search size={14} /><span>Search or type a command</span>
          </button>
        </div>
        <div className="title-right">
          <button className={`icon-chip ${settings.ai_panel_visible ? 'active' : ''}`}
            title="Toggle AI Panel (Ctrl+Alt+I)" aria-pressed={settings.ai_panel_visible}
            onClick={() => void toggleAi()}
          >AI</button>
        </div>
      </header>

      {mode && (
        <div className="cmd-overlay" onClick={() => setMode(null)}>
          <div className="cmd-palette glass-panel" role="dialog" aria-label="Command palette" onClick={(e) => e.stopPropagation()}>
            <div className="cmd-mode-tabs">
              <button className={mode === 'command' ? 'active' : ''} onClick={() => openPalette('command')}>Commands</button>
              <button className={mode === 'file' ? 'active' : ''} onClick={() => openPalette('file')}>Go to File</button>
            </div>
            <input
              autoFocus ref={inputRef}
              placeholder={mode === 'file' ? 'Type a file name…' : 'Type a command…'}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setSelected(0)
                setFileHits([])
                setSearching(mode === 'file' && !!workspaceRoot && !!e.target.value.trim())
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Enter' && results[selectedIndex]) run(results[selectedIndex].run)
                if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && results.length) {
                  e.preventDefault()
                  const step = e.key === 'ArrowDown' ? 1 : -1
                  const index = (selectedIndex + step + results.length) % results.length
                  setSelected(index)
                  listRef.current?.children[index]?.scrollIntoView({ block: 'nearest' })
                }
              }}
            />
            <div className="cmd-list" ref={listRef} role="listbox" aria-label="Results">
              {results.map((item, i) => (
                <button key={item.label} role="option" aria-selected={i === selectedIndex} title={item.label} onClick={() => run(item.run)}>
                  {mode === 'file' && workspaceRoot ? item.label.slice(workspaceRoot.length + 1) : item.label}
                </button>
              ))}
            </div>
            {!results.length && (
              <div className="muted small">
                {mode === 'command' ? 'No matching commands.' : !workspaceRoot ? 'Open a folder first.' :
                  searching && query.trim() ? 'Searching…' : query.trim() ? 'No matching files.' : 'Enter a file name.'}
              </div>
            )}
          </div>
        </div>
      )}

      {help && (
        <div className="cmd-overlay" onClick={() => setHelp(null)}>
          <div className="modal-card glass-panel" role="dialog" aria-label={help === 'about' ? 'About Tzcode' : 'Documentation'} onClick={(e) => e.stopPropagation()}>
            {help === 'about' ? (
              <>
                <h2>About Tzcode</h2>
                <p><strong>Tzcode 0.4</strong> · Open-source IDE · MIT license</p>
                <p>Tauri 2, React, Monaco, xterm.js and Rust.</p>
              </>
            ) : (
              <>
                <h2>Documentation</h2>
                <div className="sidebar-form stacked">
                  {['README.md', 'docs/环境配置说明.md', 'docs/启动说明.md'].map((path) => (
                    <button key={path} disabled={!workspaceRoot} onClick={async () => {
                      if (await openFile(`${workspaceRoot}/${path}`)) setHelp(null)
                    }}>{path}</button>
                  ))}
                  {!workspaceRoot && <button onClick={() => void openFolder()}>Open the Tzcode folder</button>}
                </div>
              </>
            )}
            <div className="modal-actions">
              <button className="primary-btn" onClick={() => setHelp(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
