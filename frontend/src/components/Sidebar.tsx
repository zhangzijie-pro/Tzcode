import { useAppStore } from '../stores/appStore'
import { Explorer } from './sidebar/Explorer'
import { SearchPanel } from './sidebar/SearchPanel'
import { GitPanel } from './sidebar/GitPanel'
import { ExtensionsPanel } from './sidebar/ExtensionsPanel'
import { RemotePanel } from './sidebar/RemotePanel'
import { SettingsPanel } from './sidebar/SettingsPanel'

export function Sidebar() {
  const activity = useAppStore((s) => s.activity)
  const visible = useAppStore((s) => s.settings.sidebar_visible)
  const workspace = useAppStore((s) => s.workspaceRoot)
  if (!visible) return null

  return (
    <aside className="sidebar">
      {activity === 'explorer' && <Explorer key={workspace} />}
      {activity === 'search' && <SearchPanel key={workspace} />}
      {activity === 'git' && <GitPanel key={workspace} />}
      {activity === 'extensions' && <ExtensionsPanel />}
      {activity === 'remote' && <RemotePanel />}
      {activity === 'settings' && <SettingsPanel />}
    </aside>
  )
}
