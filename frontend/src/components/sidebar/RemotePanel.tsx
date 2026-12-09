import { useEffect, useState } from 'react'
import { api, isTauri } from '../../lib/tauri'
import { useAppStore } from '../../stores/appStore'

interface Target {
  id: string
  name: string
  host: string
  user: string
  port: number
  path: string
}

export function RemotePanel() {
  const setStatus = useAppStore((s) => s.setStatus)
  const [targets, setTargets] = useState<Target[]>([])
  const empty = { name: '', host: '', user: '', port: '22', path: '~' }
  const [form, setForm] = useState(empty)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState<string | null>(null)
  const port = Number(form.port)
  const valid = !!form.host.trim() && !!form.user.trim() && Number.isInteger(port) && port > 0 && port <= 65535

  useEffect(() => {
    let mounted = true
    void api<{ targets: Target[] }>('load_remote_targets')
      .then((data) => { if (mounted) setTargets(data.targets || []) })
      .catch((error) => { if (mounted) setStatus(`Could not load SSH targets: ${error}`) })
    return () => { mounted = false }
  }, [setStatus])

  const save = async () => {
    if (!valid || saving) return
    const host = form.host.trim()
    const user = form.user.trim()
    const path = form.path.trim() || '~'
    const name = form.name.trim()
    const next = [...targets, { id: crypto.randomUUID(), host, user, port, path, name }]
    setSaving(true)
    try {
      await api('save_remote_targets', { targets: { targets: next } })
      setTargets(next)
      setForm(empty)
      setStatus(`Saved SSH target ${name || host}`)
    } catch (error) {
      setStatus(`Could not save SSH target: ${error}`)
    } finally {
      setSaving(false)
    }
  }

  const test = async (t: Target) => {
    setTesting(t.id)
    try {
      const out = await api<string>('test_ssh_remote', { user: t.user, host: t.host, port: t.port })
      setStatus(`SSH OK: ${out}`)
    } catch (e) {
      setStatus(`SSH failed: ${e}`)
    } finally {
      setTesting(null)
    }
  }

  return (
    <div className="sidebar-panel">
      <div className="sidebar-header"><span>REMOTE</span></div>
      <p className="muted small">Save connection details and test SSH access.</p>
      <form className="sidebar-form stacked" onSubmit={(event) => { event.preventDefault(); void save() }}>
        <input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input placeholder="Host" value={form.host} onChange={(e) => setForm({ ...form, host: e.target.value })} />
        <input placeholder="User" value={form.user} onChange={(e) => setForm({ ...form, user: e.target.value })} />
        <input aria-label="Port" placeholder="Port" type="number" min="1" max="65535" value={form.port} onChange={(e) => setForm({ ...form, port: e.target.value })} />
        <input placeholder="Remote path" value={form.path} onChange={(e) => setForm({ ...form, path: e.target.value })} />
        <button className="primary-btn" disabled={saving || !valid}>Save target</button>
      </form>
      {targets.map((t) => (
        <div key={t.id} className="ext-card">
          <strong>{t.name || t.host}</strong>
          <div className="muted">{t.user}@{t.host}:{t.port} {t.path}</div>
          <button disabled={!!testing || !isTauri()} title={isTauri() ? undefined : 'Available in the desktop app'} onClick={() => void test(t)}>{testing === t.id ? 'Testing…' : 'Test SSH'}</button>
        </div>
      ))}
    </div>
  )
}
