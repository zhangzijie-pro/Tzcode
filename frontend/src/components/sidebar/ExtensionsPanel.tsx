import { useCallback, useEffect, useState } from 'react'
import { api } from '../../lib/tauri'
import { useAppStore } from '../../stores/appStore'

interface Ext {
  manifest: { id: string; name: string; version: string; description: string }
  root: string
  script: string
}

export function ExtensionsPanel() {
  const setStatus = useAppStore((s) => s.setStatus)
  const [exts, setExts] = useState<Ext[]>([])

  const refresh = useCallback(() => api<Ext[]>('list_extensions')
    .then(setExts)
    .catch((error) => setStatus(`Could not load extensions: ${error}`)), [setStatus])

  useEffect(() => { void refresh() }, [refresh])

  const installSample = async () => {
    try {
      const path = await api<string>('ensure_sample_extension')
      await refresh()
      setStatus(`Sample extension installed at ${path}`)
    } catch (error) {
      setStatus(`Could not install sample extension: ${error}`)
    }
  }

  const runExtension = async (ext: Ext) => {
    const commands: Array<() => void | Promise<void>> = []
    const extensionApi = {
      registerCommand: (_id: string, run: () => void | Promise<void>) => commands.push(run),
      notify: setStatus,
    }
    const url = URL.createObjectURL(new Blob([ext.script], { type: 'text/javascript' }))
    try {
      const module = await import(/* @vite-ignore */ url)
      if (typeof module.activate !== 'function') throw new Error('Missing activate export')
      const handle = await module.activate(extensionApi)
      try {
        for (const command of commands) await command()
        if (!commands.length) setStatus(`Activated ${ext.manifest.name}`)
      } finally {
        await handle?.dispose?.()
      }
    } catch (error) {
      setStatus(`Extension error: ${error}`)
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  return (
    <div className="sidebar-panel">
      <div className="sidebar-header">
        <span>EXTENSIONS</span>
        <button className="link-btn" onClick={() => void refresh()}>Refresh</button>
      </div>
      <button className="primary-btn" onClick={() => void installSample()}>Install sample extension</button>
      {exts.length === 0 && <div className="sidebar-empty">No extensions found. Put packages under ./extensions or config/tzcode/extensions.</div>}
      {exts.map((e) => (
        <div key={e.root} className="ext-card">
          <strong>{e.manifest.name}</strong> <span className="muted">v{e.manifest.version}</span>
          <div className="muted">{e.manifest.description}</div>
          <button disabled={!e.script} onClick={() => void runExtension(e)}>Run</button>
        </div>
      ))}
    </div>
  )
}
