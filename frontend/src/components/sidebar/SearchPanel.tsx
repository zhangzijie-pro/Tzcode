import { useState } from 'react'
import { api } from '../../lib/tauri'
import { useAppStore } from '../../stores/appStore'
import { useEditorStore } from '../../stores/editorStore'

interface Hit { path: string; line: number; text: string }

export function SearchPanel() {
  const root = useAppStore((s) => s.workspaceRoot)
  const openFile = useEditorStore((s) => s.openFile)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<Hit[]>([])
  const [searched, setSearched] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const run = async () => {
    if (!root || !query.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      setHits(await api<Hit[]>('search_workspace', { root, query: query.trim(), caseSensitive: false, maxResults: 200 }))
    } catch (failure) {
      setHits([])
      setError(String(failure))
    } finally {
      setSearched(true)
      setBusy(false)
    }
  }

  return (
    <div className="sidebar-panel">
      <div className="sidebar-header"><span>SEARCH</span></div>
      <form className="sidebar-form" onSubmit={(event) => { event.preventDefault(); void run() }}>
        <input className="search-input" aria-label="Search in workspace" value={query} placeholder="Search in workspace" onChange={(e) => setQuery(e.target.value)} />
        <button disabled={busy || !root || !query.trim()}>{busy ? '…' : 'Search'}</button>
      </form>
      {!root && <div className="sidebar-empty">Open a folder first.</div>}
      {error && <div role="alert" className="small">{error}</div>}
      {searched && !busy && !error && !hits.length && <div className="sidebar-empty">No matching results.</div>}
      <div className="search-results">
        {hits.map((h, i) => (
          <button key={`${h.path}:${h.line}:${i}`} className="search-hit" title={`${h.path}:${h.line}`} onClick={() => void openFile(h.path, h.line)}>
            <div className="hit-path">{h.path.split(/[/\\]/).slice(-2).join('/')} :{h.line}</div>
            <div className="hit-text">{h.text}</div>
          </button>
        ))}
      </div>
    </div>
  )
}
