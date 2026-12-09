import { useEditorStore } from '../stores/editorStore'
import { useAppStore } from '../stores/appStore'

export function StatusBar() {
  const activePath = useEditorStore((s) => s.activePath)
  const tabs = useEditorStore((s) => s.tabs)
  const languages = useEditorStore((s) => s.languages)
  const setLanguage = useEditorStore((s) => s.setLanguage)
  const statusMessage = useAppStore((s) => s.statusMessage)
  const root = useAppStore((s) => s.workspaceRoot)
  const active = tabs.find((t) => t.path === activePath)

  return (
    <footer className="status-bar">
      <div className="status-left">
        <span role="status" title={statusMessage}>{statusMessage}</span>
        {root && <span className="muted" title={root}>{root}</span>}
      </div>
      <div className="status-right">
        {active && (
          <>
            <span>{active.dirty ? 'Unsaved' : 'Saved'}</span>
            <span title={active.path}>{active.name}</span>
            <label className="lang-select">
              <select
                value={active.language}
                onChange={(e) => setLanguage(active.path, e.target.value)}
                title="Language mode"
              >
                {(languages.includes(active.language) ? languages : [active.language, ...languages]).map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </label>
          </>
        )}
        <span className="version">Tzcode 0.4</span>
      </div>
    </footer>
  )
}
