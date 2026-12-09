import { useCallback, useEffect, useState } from 'react'
import { api } from '../../lib/tauri'
import { useAppStore } from '../../stores/appStore'
import { useEditorStore } from '../../stores/editorStore'

interface Entry { path: string; status: string; staged?: boolean }
interface Status { workdir?: string; branch: string; is_repo: boolean; entries: Entry[] }
interface Commit { id: string; summary: string; author: string; time: number }

export function GitPanel() {
  const workspace = useAppStore((s) => s.workspaceRoot)
  const setStatusMsg = useAppStore((s) => s.setStatus)
  const openFile = useEditorStore((s) => s.openFile)
  const showDiff = useEditorStore((s) => s.showDiff)
  const [status, setStatus] = useState<Status | null>(null)
  const [log, setLog] = useState<Commit[]>([])
  const [branches, setBranches] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const root = status?.workdir || workspace

  const absPath = (rel: string) => `${root?.replace(/[/\\]+$/, '')}/${rel}`

  const refresh = useCallback((signal?: AbortSignal) => {
    if (!workspace) return
    return api<Status>('git_status', { root: workspace }).then(async (data) => {
      if (signal?.aborted) return
      setStatus(data)
      if (!data.is_repo) return
      const repoRoot = data.workdir || workspace
      const [history, names] = await Promise.all([
        api<Commit[]>('git_log', { root: repoRoot, limit: 20 }),
        api<string[]>('git_branches', { root: repoRoot }),
      ])
      if (signal?.aborted) return
      setLog(history)
      setBranches(names)
    }).catch((error) => {
      if (!signal?.aborted) setStatusMsg(`Could not load Git status: ${error}`)
    })
  }, [workspace, setStatusMsg])

  useEffect(() => {
    const controller = new AbortController()
    void refresh(controller.signal)
    return () => controller.abort()
  }, [refresh])

  const mutate = async (command: string, args: Record<string, unknown>, success: string) => {
    if (!root || busy) return
    setBusy(true)
    try {
      await api(command, { root, ...args })
      if (command === 'git_commit') setMessage('')
      setStatusMsg(success)
      await refresh()
    } catch (error) {
      setStatusMsg(`Git operation failed: ${error}`)
    } finally {
      setBusy(false)
    }
  }

  const viewDiff = async (entry: Entry) => {
    if (!root) return
    const path = entry.path
    const full = absPath(path)
    try {
      const index = await api<string>('git_file_at_index', { root, path })
      const [original, modified] = entry.staged
        ? [await api<string>('git_file_at_head', { root, path }), index]
        : [index, entry.status === 'D' ? '' : (await api<{ content: string }>('read_text_file', { path: full })).content]
      showDiff(full, original, modified, true)
    } catch (error) {
      setStatusMsg(`Could not view diff: ${error}`)
    }
  }

  const staged = status?.entries.filter((e) => e.staged) || []
  const unstaged = status?.entries.filter((e) => !e.staged) || []

  return (
    <div className="sidebar-panel">
      <div className="sidebar-header">
        <span>SOURCE CONTROL</span>
        <button className="link-btn" disabled={busy || !workspace} onClick={() => void refresh()}>Refresh</button>
      </div>
      {!status?.is_repo && <div className="sidebar-empty">{!workspace ? 'Open a folder first.' : status ? 'No Git repository found.' : 'Checking Git status…'}</div>}
      {status?.is_repo && (
        <>
          <div className="git-branch">branch: {status.branch}</div>
          <div className="sidebar-form stacked">
            <select
              value={status.branch}
              disabled={busy || !branches.length}
              onChange={(e) => {
                const branch = e.target.value
                if (useEditorStore.getState().tabs.some((tab) => tab.dirty)) {
                  setStatusMsg('Save open changes before switching branches.')
                  return
                }
                void mutate('git_checkout', { branch }, `Checked out ${branch}`)
              }}
              title="Switch branch"
            >
              {Array.from(new Set([status.branch, ...branches])).map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <input value={message} placeholder="Commit message" onChange={(e) => setMessage(e.target.value)} />
            <div className="btn-row">
              <button disabled={busy || !message.trim() || !staged.length} onClick={() => void mutate('git_commit', { message: message.trim(), stageAll: false }, 'Committed staged changes')}>Commit Staged</button>
              <button disabled={busy || !message.trim() || !status.entries.length} onClick={() => void mutate('git_commit', { message: message.trim(), stageAll: true }, 'Committed all changes')}>Commit All</button>
            </div>
            <button disabled={busy || !unstaged.length} onClick={() => void mutate('git_stage_all', {}, 'Staged all changes')}>Stage All</button>
          </div>

          <div className="section-title">Staged ({staged.length})</div>
          {staged.length === 0 && <div className="muted small">No staged changes</div>}
          {staged.map((e) => (
            <div key={`s:${e.path}`} className="git-row">
              <button className="git-entry" title={e.path} onClick={() => void (e.status === 'D' ? viewDiff(e) : openFile(absPath(e.path)))}>
                <span className="git-badge">{e.status}</span>
                <span>{e.path}</span>
              </button>
              <div className="git-actions">
                <button className="link-btn" onClick={() => void viewDiff(e)}>Diff</button>
                <button className="link-btn" disabled={busy} onClick={() => void mutate('git_unstage', { paths: [e.path] }, `Unstaged ${e.path}`)}>Unstage</button>
              </div>
            </div>
          ))}

          <div className="section-title">Changes ({unstaged.length})</div>
          {unstaged.length === 0 && <div className="muted small">No unstaged changes</div>}
          {unstaged.map((e) => (
            <div key={`u:${e.path}`} className="git-row">
              <button className="git-entry" title={e.path} onClick={() => void (e.status === 'D' ? viewDiff(e) : openFile(absPath(e.path)))}>
                <span className="git-badge">{e.status}</span>
                <span>{e.path}</span>
              </button>
              <div className="git-actions">
                <button className="link-btn" onClick={() => void viewDiff(e)}>Diff</button>
                <button className="link-btn" disabled={busy} onClick={() => void mutate('git_stage', { paths: [e.path] }, `Staged ${e.path}`)}>Stage</button>
              </div>
            </div>
          ))}

          <div className="section-title">History</div>
          {log.map((c) => (
            <div key={c.id} className="git-commit">
              <strong>{c.id}</strong> {c.summary}
              <div className="muted">{c.author}</div>
            </div>
          ))}
        </>
      )}
    </div>
  )
}
