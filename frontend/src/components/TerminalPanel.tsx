import { useCallback, useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { api, isTauri, onEvent } from '../lib/tauri'
import { useAppStore } from '../stores/appStore'
import { Plus, X } from 'lucide-react'

interface Session {
  key: string
  title: string
  cwd: string | null
}

function TerminalSession({ session, active }: { session: Session; active: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const terminal = useRef<Terminal | null>(null)

  useEffect(() => {
    const element = host.current
    if (!element) return
    const term = new Terminal({
      convertEol: true,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
      fontSize: 13,
      theme: { background: '#0e1116', foreground: '#d7dae0' },
    })
    terminal.current = term
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(element)
    fit.fit()

    const id = crypto.randomUUID()
    let disposed = false
    let running = false
    let unlisten: (() => void) | undefined
    const report = (error: unknown) => {
      if (!disposed) useAppStore.getState().setStatus(`Terminal: ${error}`)
    }
    const resize = () => {
      if (!element.clientWidth || !element.clientHeight) return
      fit.fit()
      if (running) void api('terminal_resize', { id, cols: term.cols, rows: term.rows }).catch(report)
    }

    if (isTauri()) {
      void (async () => {
        const cleanup = await onEvent<{ id: string; data: string }>('terminal-output', (payload) => {
          if (!disposed && payload.id === id) term.write(payload.data)
        })
        if (disposed) {
          cleanup()
          return
        }
        unlisten = cleanup
        await api('terminal_create', { id, cwd: session.cwd, cols: term.cols, rows: term.rows })
        if (disposed) {
          await api('terminal_close', { id })
          return
        }
        running = true
        resize()
      })().catch((error) => {
        if (!disposed) term.writeln(`Could not start shell: ${error}`)
        report(error)
      })
      term.onData((data) => {
        if (running) void api('terminal_write', { id, data }).catch(report)
      })
    } else {
      term.writeln('Browser preview. The desktop app runs a local shell.')
    }

    const observer = new ResizeObserver(resize)
    observer.observe(element)
    return () => {
      disposed = true
      observer.disconnect()
      unlisten?.()
      terminal.current = null
      term.dispose()
      if (running) void api('terminal_close', { id }).catch(() => {})
    }
  }, [session.cwd])

  useEffect(() => {
    if (active) terminal.current?.focus()
  }, [active])

  return <div className="terminal-host" hidden={!active} ref={host} />
}

export function TerminalPanel() {
  const ready = useAppStore((s) => s.settingsLoaded)
  const visible = useAppStore((s) => s.settings.terminal_visible)
  const root = useAppStore((s) => s.workspaceRoot)
  const saveSettings = useAppStore((s) => s.saveSettings)
  const [sessions, setSessions] = useState<Session[]>([])
  const [activeKey, setActiveKey] = useState('')
  const nextNumber = useRef(1)
  const autoStarted = useRef(false)

  const addSession = useCallback((focus = true) => {
    const number = nextNumber.current++
    const key = String(number)
    setSessions((current) => [...current, { key, title: `Shell ${number}`, cwd: root }])
    if (focus) setActiveKey(key)
  }, [root])

  useEffect(() => {
    if (!visible) autoStarted.current = false
    if (!ready || !visible || sessions.length || autoStarted.current) return
    autoStarted.current = true
    addSession(false)
  }, [ready, visible, sessions.length, addSession])

  const active = sessions.find((session) => session.key === activeKey) ?? sessions[0]

  const closeSession = (key: string) => {
    const next = sessions.filter((session) => session.key !== key)
    setSessions(next)
    if (!next.length) void saveSettings({ terminal_visible: false })
    if (active?.key === key) setActiveKey(next.at(-1)?.key ?? '')
  }

  return (
    <div className="terminal-panel" hidden={!visible}>
      <div className="terminal-header">
        <div className="term-tabs">
          {sessions.map((session) => (
            <div key={session.key} className={`term-tab ${session.key === active?.key ? 'active' : ''}`}>
              <button aria-current={session.key === active?.key} onClick={() => setActiveKey(session.key)}>{session.title}</button>
              <button className="term-tab-close" title={`Close ${session.title}`} onClick={() => closeSession(session.key)}><X size={12} /></button>
            </div>
          ))}
        </div>
        <div className="header-actions">
          <button className="icon-btn" title="New Terminal" onClick={() => addSession()}><Plus size={16} /></button>
          <button className="link-btn" onClick={() => void saveSettings({ terminal_visible: false })}>Hide</button>
        </div>
      </div>
      {sessions.map((session) => <TerminalSession key={session.key} session={session} active={visible && session.key === active?.key} />)}
    </div>
  )
}
