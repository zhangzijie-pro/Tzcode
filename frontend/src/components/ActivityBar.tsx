import {
  Files, Search, GitBranch, Blocks, MonitorSmartphone, Settings, Bot,
} from 'lucide-react'
import { useAppStore, type Activity } from '../stores/appStore'

const items: { id: Activity; icon: typeof Files; title: string }[] = [
  { id: 'explorer', icon: Files, title: 'Explorer' },
  { id: 'search', icon: Search, title: 'Search' },
  { id: 'git', icon: GitBranch, title: 'Source Control' },
  { id: 'extensions', icon: Blocks, title: 'Extensions' },
  { id: 'remote', icon: MonitorSmartphone, title: 'Remote' },
  { id: 'settings', icon: Settings, title: 'Settings' },
]

export function ActivityBar() {
  const activity = useAppStore((s) => s.activity)
  const setActivity = useAppStore((s) => s.setActivity)
  const saveSettings = useAppStore((s) => s.saveSettings)
  const aiVisible = useAppStore((s) => s.settings.ai_panel_visible)

  return (
    <div className="activity-bar">
      <div className="activity-top">
        {items.slice(0, 5).map(({ id, icon: Icon, title }) => (
          <button
            key={id}
            className={`activity-btn ${activity === id ? 'active' : ''}`}
            title={title}
            onClick={() => setActivity(id)}
          >
            <Icon size={22} strokeWidth={1.6} />
          </button>
        ))}
      </div>
      <div className="activity-bottom">
        <button
          className={`activity-btn ${aiVisible ? 'active' : ''}`}
          title="Toggle AI Panel"
          onClick={() => saveSettings({ ai_panel_visible: !aiVisible })}
        >
          <Bot size={22} strokeWidth={1.6} />
        </button>
        <button
          className={`activity-btn ${activity === 'settings' ? 'active' : ''}`}
          title="Settings"
          onClick={() => setActivity('settings')}
        >
          <Settings size={22} strokeWidth={1.6} />
        </button>
      </div>
    </div>
  )
}
