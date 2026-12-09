import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, ChevronDown, File, Folder, FolderOpen, FilePlus, FolderPlus, RefreshCw } from 'lucide-react'
import { api } from '../../lib/tauri'
import { useAppStore } from '../../stores/appStore'
import { useEditorStore } from '../../stores/editorStore'

interface Node {
  name: string
  path: string
  is_dir: boolean
  children?: Node[] | null
}

interface CtxMenu {
  x: number
  y: number
  node: Node | null
}

function joinPath(parent: string, name: string) {
  if (parent.endsWith('/') || parent.endsWith('\\')) return parent + name
  return parent.includes('\\') ? `${parent}\\${name}` : `${parent}/${name}`
}

function TreeNode({
  node,
  depth,
  onContext,
  refreshKey,
}: {
  node: Node
  depth: number
  onContext: (e: React.MouseEvent, n: Node) => void
  refreshKey: number
}) {
  const [open, setOpen] = useState(depth < 1)
  const [children, setChildren] = useState<Node[] | null>(node.children ?? null)
  const openFile = useEditorStore((s) => s.openFile)

  const toggle = async () => {
    if (!node.is_dir) {
      await openFile(node.path)
      return
    }
    try {
      if (!open && (!children || children.length === 0)) {
        setChildren(await api<Node[]>('read_dir_tree', { root: node.path, depth: 1 }))
      }
      setOpen(!open)
    } catch (error) {
      useAppStore.getState().setStatus(`Could not expand folder: ${error}`)
    }
  }

  return (
    <div>
      <button
        className="tree-row"
        title={node.name}
        aria-expanded={node.is_dir ? open : undefined}
        style={{ paddingLeft: 8 + Math.min(depth, 8) * 10 }}
        onClick={() => void toggle()}
        onContextMenu={(e) => onContext(e, node)}
      >
        {node.is_dir ? (open ? <ChevronDown size={14} /> : <ChevronRight size={14} />) : <span style={{ width: 14 }} />}
        {node.is_dir ? (open ? <FolderOpen size={14} /> : <Folder size={14} />) : <File size={14} />}
        <span className="tree-name">{node.name}</span>
      </button>
      {node.is_dir && open && children?.map((c) => (
        <TreeNode key={`${c.path}:${refreshKey}`} node={c} depth={depth + 1} onContext={onContext} refreshKey={refreshKey} />
      ))}
    </div>
  )
}

export function Explorer() {
  const root = useAppStore((s) => s.workspaceRoot)
  const openFolder = useAppStore((s) => s.openFolder)
  const setStatus = useAppStore((s) => s.setStatus)
  const openFile = useEditorStore((s) => s.openFile)
  const remapTabs = useEditorStore((s) => s.remapTabs)
  const [tree, setTree] = useState<Node[]>([])
  const [refreshKey, setRefreshKey] = useState(0)
  const [dialog, setDialog] = useState<{ title: string; action: (name: string) => Promise<void> } | null>(null)
  const [name, setName] = useState('')
  const [ctx, setCtx] = useState<CtxMenu | null>(null)

  const reload = useCallback((signal?: AbortSignal) => {
    if (!root) return
    return api<Node[]>('read_dir_tree', { root, depth: 2 })
      .then((nodes) => {
        if (signal?.aborted) return
        setTree(nodes)
        setRefreshKey((key) => key + 1)
      })
      .catch((error) => {
        if (!signal?.aborted) setStatus(`Could not refresh Explorer: ${error}`)
      })
  }, [root, setStatus])

  useEffect(() => {
    const controller = new AbortController()
    void reload(controller.signal)
    return () => controller.abort()
  }, [reload])

  useEffect(() => {
    if (!ctx) return
    const close = () => setCtx(null)
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') close() }
    window.addEventListener('click', close)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('keydown', escape)
    }
  }, [ctx])

  const parentDir = (node: Node | null) => {
    if (!root) return null
    if (!node) return root
    if (node.is_dir) return node.path
    const parts = node.path.replace(/\\/g, '/').split('/')
    parts.pop()
    return parts.join('/') || root
  }

  const newFile = async (base: Node | null, name: string) => {
    const dir = parentDir(base)
    if (!dir) return
    const path = joinPath(dir, name)
    try {
      await api('create_file', { path })
      setStatus(`Created ${name}`)
      await reload()
      await openFile(path)
    } catch (e) {
      setStatus(`Create file failed: ${e}`)
    }
  }

  const newFolder = async (base: Node | null, name: string) => {
    const dir = parentDir(base)
    if (!dir) return
    const path = joinPath(dir, name)
    try {
      await api('create_directory', { path })
      setStatus(`Created folder ${name}`)
      await reload()
    } catch (e) {
      setStatus(`Create folder failed: ${e}`)
    }
  }

  const rename = async (node: Node, name: string) => {
    if (name === node.name) return
    const parts = node.path.replace(/\\/g, '/').split('/')
    parts.pop()
    const parentPath = parts.join('/') || root!
    const to = joinPath(parentPath, name)
    try {
      await api('rename_path', { from: node.path, to })
      remapTabs(node.path, to)
      setStatus(`Renamed to ${name}`)
      await reload()
    } catch (e) {
      setStatus(`Rename failed: ${e}`)
    }
  }

  const remove = async (node: Node) => {
    if (!window.confirm(`Delete ${node.name}?`)) return
    try {
      await api('delete_path', { path: node.path })
      remapTabs(node.path)
      setStatus(`Deleted ${node.name}`)
      await reload()
    } catch (e) {
      setStatus(`Delete failed: ${e}`)
    }
  }

  const askName = (title: string, action: (name: string) => Promise<void>, value = '') => {
    setCtx(null)
    setName(value)
    setDialog({ title, action })
  }
  const validName = !!name.trim() && !/[/\\]/.test(name) && !['.', '..'].includes(name.trim())

  const onContext = (e: React.MouseEvent, node: Node) => {
    e.preventDefault()
    e.stopPropagation()
    setCtx({ x: e.clientX, y: e.clientY, node })
  }

  return (
    <div className="sidebar-panel" onContextMenu={(e) => {
      if (!root) return
      e.preventDefault()
      setCtx({ x: e.clientX, y: e.clientY, node: null })
    }}>
      <div className="sidebar-header">
        <span>EXPLORER</span>
        <div className="header-actions">
          <button className="icon-btn" title="New File" onClick={() => askName('New File', (value) => newFile(null, value))} disabled={!root}><FilePlus size={14} /></button>
          <button className="icon-btn" title="New Folder" onClick={() => askName('New Folder', (value) => newFolder(null, value))} disabled={!root}><FolderPlus size={14} /></button>
          <button className="icon-btn" title="Refresh" onClick={() => void reload()} disabled={!root}><RefreshCw size={14} /></button>
          <button className="icon-btn" title="Open Folder" onClick={() => void openFolder()}><FolderOpen size={15} /></button>
        </div>
      </div>
      {!root && <button className="primary-btn" onClick={() => void openFolder()}>Open Folder</button>}
      {root && (
        <>
          <div className="workspace-title" title={root}>{root.split(/[/\\]/).pop()}</div>
          <div className="tree">{tree.map((n) => (
            <TreeNode key={`${n.path}:${refreshKey}`} node={n} depth={0} onContext={onContext} refreshKey={refreshKey} />
          ))}</div>
        </>
      )}
      {ctx && createPortal(
        <div className="context-menu glass-panel" style={{ left: Math.max(4, Math.min(ctx.x, window.innerWidth - 168)), top: Math.max(4, Math.min(ctx.y, window.innerHeight - (ctx.node ? 176 : 112))) }} onClick={(e) => e.stopPropagation()}>
          <button onClick={() => { askName('New File', (value) => newFile(ctx.node, value)) }}>New File</button>
          <button onClick={() => { askName('New Folder', (value) => newFolder(ctx.node, value)) }}>New Folder</button>
          {ctx.node && <button onClick={() => { askName('Rename', (value) => rename(ctx.node!, value), ctx.node!.name) }}>Rename</button>}
          {ctx.node && <button className="danger" onClick={() => { void remove(ctx.node!); setCtx(null) }}>Delete</button>}
          <button onClick={() => { void reload(); setCtx(null) }}>Refresh</button>
        </div>, document.body
      )}
      {dialog && createPortal(
        <div className="cmd-overlay" onClick={() => setDialog(null)}>
          <form className="modal-card glass-panel" role="dialog" aria-label={dialog.title} onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => { if (event.key === 'Escape') setDialog(null) }}
            onSubmit={(event) => {
              event.preventDefault()
              if (!validName) return
              void dialog.action(name.trim())
              setDialog(null)
            }}
          >
            <h2>{dialog.title}</h2>
            <input autoFocus aria-label="Name" placeholder="Name" value={name} onChange={(event) => setName(event.target.value)} />
            <div className="modal-actions">
              <button type="button" onClick={() => setDialog(null)}>Cancel</button>
              <button className="primary-btn" disabled={!validName} type="submit">{dialog.title === 'Rename' ? 'Rename' : 'Create'}</button>
            </div>
          </form>
        </div>, document.body
      )}
    </div>
  )
}
