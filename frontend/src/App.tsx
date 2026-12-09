import { useEffect } from 'react'
import { TitleBar } from './components/TitleBar'
import { ActivityBar } from './components/ActivityBar'
import { Sidebar } from './components/Sidebar'
import { EditorArea } from './components/EditorArea'
import { AiPanel } from './components/AiPanel'
import { TerminalPanel } from './components/TerminalPanel'
import { StatusBar } from './components/StatusBar'
import { useAppStore } from './stores/appStore'
import { useEditorStore } from './stores/editorStore'

export default function App() {
  const loadSettings = useAppStore((s) => s.loadSettings)
  const loadLanguages = useEditorStore((s) => s.loadLanguages)
  const aiVisible = useAppStore((s) => s.settings.ai_panel_visible)
  const saveSettings = useAppStore((s) => s.saveSettings)

  useEffect(() => {
    void loadSettings()
    void loadLanguages()
  }, [loadSettings, loadLanguages])

  return (
    <div className="app-shell">
      <TitleBar />
      <div className="app-main">
        <ActivityBar />
        <Sidebar />
        <div className="center-column">
          <EditorArea />
          <TerminalPanel />
        </div>
        {!aiVisible && (
          <button
            className="ai-toggle-rail"
            title="Show AI Panel (Ctrl+Alt+I)"
            onClick={() => void saveSettings({ ai_panel_visible: true })}
          >
            AI
          </button>
        )}
        <AiPanel />
      </div>
      <StatusBar />
    </div>
  )
}
