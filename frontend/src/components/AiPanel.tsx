import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { api, onEvent } from '../lib/tauri'
import { useAppStore } from '../stores/appStore'
import { useEditorStore } from '../stores/editorStore'

type Backend = 'api' | 'openai_compatible' | 'cli'

interface Agent {
  id: string
  name: string
  role: string
  provider: string
  model: string
  system_prompt: string
  enabled: boolean
  color: string
  backend?: Backend
  base_url?: string | null
  cli_command?: string | null
}

interface ChatMessage {
  id: string
  role: string
  agent_id?: string | null
  agent_name?: string | null
  content: string
  ts: number
}

interface ChatSession {
  id: string
  title: string
  mode: string
  agent_ids: string[]
  turn_order: string[]
  messages: ChatMessage[]
  created_at: number
  updated_at: number
}

interface ChatStore {
  sessions: ChatSession[]
  active_id?: string | null
}

interface ProposedEdit {
  id: string
  path: string
  original: string
  proposed: string
  agent_name: string
  applied: boolean
}

export function AiPanel() {
  const visible = useAppStore((s) => s.settings.ai_panel_visible)
  const workspaceRoot = useAppStore((s) => s.workspaceRoot)
  const customBase = useAppStore((s) => s.settings.custom_provider_base_url)
  const setStatus = useAppStore((s) => s.setStatus)
  const aiRoundTick = useAppStore((s) => s.aiRoundTick)
  const showDiff = useEditorStore((s) => s.showDiff)
  const activePath = useEditorStore((s) => s.activePath)
  const tabs = useEditorStore((s) => s.tabs)

  const [agents, setAgents] = useState<Agent[]>([])
  const [store, setStore] = useState<ChatStore>({ sessions: [], active_id: null })
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [edits, setEdits] = useState<ProposedEdit[]>([])
  const [showNew, setShowNew] = useState(false)
  const [newTitle, setNewTitle] = useState('New chat')
  const [newMode, setNewMode] = useState<'single' | 'group'>('group')
  const [pickIds, setPickIds] = useState<string[]>([])
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null)
  const promptRef = useRef<HTMLTextAreaElement>(null)
  const running = useRef(false)
  const initializing = useRef<Promise<{ agents: Agent[]; store: ChatStore }> | null>(null)
  const contentRef = useRef<HTMLDivElement>(null)

  const active = useMemo(
    () => store.sessions.find((s) => s.id === store.active_id) || store.sessions[0] || null,
    [store],
  )

  const persist = async (next: ChatStore) => {
    await api('save_chat_store', { store: next })
    setStore(next)
  }

  useEffect(() => {
    let active = true
    initializing.current ??= (async () => {
      const [config, saved] = await Promise.all([
        api<{ agents: Agent[] }>('load_agents'),
        api<ChatStore>('load_chat_store'),
      ])
      const enabled = config.agents.filter((agent) => agent.enabled).map((agent) => agent.id)
      if (saved.sessions.length || !enabled.length) return { agents: config.agents, store: saved }
      const session = await api<ChatSession>('create_chat_session', {
        title: 'Group chat', mode: 'group', agentIds: enabled, turnOrder: enabled,
      })
      return { agents: config.agents, store: { sessions: [session], active_id: session.id } }
    })()
    void initializing.current.then((result) => {
      if (active) {
        setAgents(result.agents)
        setStore(result.store)
      }
    }).catch((error) => {
      if (active) setStatus(`Could not load AI sessions: ${error}`)
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [setStatus])

  useEffect(() => {
    const content = contentRef.current
    if (content && active?.messages.length) content.scrollTop = content.scrollHeight
  }, [visible, active?.id, active?.messages.length])

  const sessionAgents = (session: ChatSession) => {
    const order = session.turn_order.length ? session.turn_order : session.agent_ids
    return order
      .map((id) => agents.find((a) => a.id === id))
      .filter((agent): agent is Agent => !!agent?.enabled)
  }

  const runAgentOnce = async (agent: Agent, transcript: string) => {
    const backend = agent.backend || 'api'
    if (backend === 'cli') {
      const template = agent.cli_command || 'codex exec "{{prompt}}"'
      const text = await api<string>('run_cli_agent', {
        commandTemplate: template,
        prompt: transcript,
        system: agent.system_prompt,
        model: agent.model,
      })
      return text
    }

    const streamId = crypto.randomUUID()
    let buffer = ''
    const unlisten = await onEvent<{ id: string; delta: string; done: boolean; error?: string }>('ai-stream', (payload) => {
      if (payload.id !== streamId) return
      if (payload.error) buffer += `\n[error] ${payload.error}`
      else if (payload.delta) buffer += payload.delta
    })

    const baseOverride =
      backend === 'openai_compatible'
        ? agent.base_url || customBase
        : agent.provider === 'custom'
          ? customBase
          : agent.base_url

    try {
      await api('ai_chat_stream', {
        req: {
          provider: agent.provider,
          model: agent.model,
          messages: [
            { role: 'system', content: agent.system_prompt },
            {
              role: 'user',
              content:
                transcript +
                `\nYou are ${agent.name} (${agent.role}). Continue the shared group transcript. For full-file edits use \`\`\`path:file fences.`,
            },
          ],
          stream_id: streamId,
          base_url_override: baseOverride || null,
        },
      })
    } finally {
      unlisten()
    }
    await new Promise((r) => setTimeout(r, 50))
    return buffer || '(no output — check API key / CLI / endpoint)'
  }

  const runRound = async () => {
    if (!prompt.trim() || !active || loading || saving || running.current) return
    const participants = sessionAgents(active)
    if (!participants.length) {
      setStatus('Enable an agent in this session before sending')
      return
    }
    running.current = true
    setBusy(true)
    try {
      const contextFile = tabs.find((t) => t.path === activePath)
      const userMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        content: prompt,
        ts: Date.now() / 1000,
      }

      let session = {
        ...active,
        messages: [...active.messages, userMsg],
        updated_at: Date.now() / 1000,
      }
      let nextStore: ChatStore = {
        ...store,
        sessions: store.sessions.map((s) => (s.id === session.id ? session : s)),
        active_id: session.id,
      }
      await persist(nextStore)

      let transcript = session.messages
        .map((m) => (m.role === 'user' ? `User: ${m.content}` : `${m.agent_name || 'Agent'}: ${m.content}`))
        .join('\n\n')
      if (workspaceRoot) transcript += `\n\nWorkspace: ${workspaceRoot}`
      if (contextFile) {
        transcript += `\nActive file: ${contextFile.path}\n\`\`\`\n${contextFile.content.slice(0, 6000)}\n\`\`\``
      }

      const collected: ProposedEdit[] = []
      const order = session.mode === 'single' ? participants.slice(0, 1) : participants

      for (const agent of order) {
        setStatus(`${agent.name} responding…`)
        let text = ''
        try {
          text = await runAgentOnce(agent, transcript)
        } catch (e) {
          text = `[error] ${e}`
        }
        const msg: ChatMessage = {
          id: crypto.randomUUID(),
          role: 'assistant',
          agent_id: agent.id,
          agent_name: agent.name,
          content: text,
          ts: Date.now() / 1000,
        }
        session = {
          ...session,
          messages: [...session.messages, msg],
          updated_at: Date.now() / 1000,
        }
        transcript += `\n\n${agent.name}: ${text}`
        nextStore = {
          ...nextStore,
          sessions: nextStore.sessions.map((s) => (s.id === session.id ? session : s)),
        }
        await persist(nextStore)

        const parsed = await api<ProposedEdit[]>('parse_agent_edits', { text, agentName: agent.name })
        for (const edit of parsed) {
          let fullPath = edit.path
          if (workspaceRoot && !edit.path.startsWith('/') && !edit.path.match(/^[A-Za-z]:/)) {
            fullPath = `${workspaceRoot}/${edit.path}`
          }
          const original = await api<string>('read_for_diff', { path: fullPath }).catch(() => '')
          collected.push({ ...edit, path: fullPath, original })
        }
      }

      setEdits((e) => [...e, ...collected])
      setPrompt((draft) => draft === prompt ? '' : draft)
      setStatus(`Round finished (${order.length} agent${order.length > 1 ? 's' : ''})`)
    } catch (error) {
      setStatus(`Could not complete the AI round: ${error}`)
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  const requestRound = useEffectEvent(() => {
    if (prompt.trim()) {
      void runRound()
    } else {
      promptRef.current?.focus()
    }
  })
  useEffect(() => {
    if (!aiRoundTick) return
    const frame = requestAnimationFrame(() => requestRound())
    return () => cancelAnimationFrame(frame)
  }, [aiRoundTick])

  const change = async (action: () => Promise<void>) => {
    if (busy || saving || loading || running.current) return
    setSaving(true)
    try {
      await action()
    } catch (error) {
      setStatus(`Could not update AI settings: ${error}`)
    } finally {
      setSaving(false)
    }
  }

  const createSession = async () => {
    const eligible = agents.filter((agent) => agent.enabled).map((agent) => agent.id)
    const chosen = pickIds.length ? pickIds.filter((id) => eligible.includes(id)) : eligible
    const ids = newMode === 'single' ? chosen.slice(0, 1) : chosen
    if (!ids.length) {
      setStatus('Select at least one agent')
      return
    }
    const session = await api<ChatSession>('create_chat_session', {
      title: newTitle.trim() || 'Chat',
      mode: newMode,
      agentIds: ids,
      turnOrder: ids,
    })
    setStore({ sessions: [session, ...store.sessions], active_id: session.id })
    setPickIds([])
    setNewTitle('New chat')
    setShowNew(false)
  }

  const deleteSession = async (id: string) => {
    if (!window.confirm('Delete this AI chat session?')) return
    const sessions = store.sessions.filter((s) => s.id !== id)
    const active_id = store.active_id === id ? sessions[0]?.id ?? null : store.active_id
    await persist({ sessions, active_id })
  }

  const duplicatePersona = async (agent: Agent) => {
    const copy: Agent = {
      ...agent,
      id: crypto.randomUUID(),
      name: `${agent.name} #2`,
      enabled: true,
    }
    const next = [...agents, copy]
    await api('save_agents', { agents: { agents: next } })
    setAgents(next)
    setShowNew(false)
    setEditingAgent(copy)
    setStatus(`Created persona "${copy.name}" — edit its system prompt`)
  }

  const savePersona = async () => {
    if (!editingAgent) return
    const next = agents.map((a) => (a.id === editingAgent.id ? editingAgent : a))
    await api('save_agents', { agents: { agents: next } })
    setAgents(next)
    setEditingAgent(null)
    setStatus(`Saved persona ${editingAgent.name}`)
  }

  const locked = loading || saving || busy
  if (!visible) return null

  return (
    <aside className="ai-panel">
      <div className="sidebar-header">
        <span>AI AGENTS</span>
        <button className="link-btn" aria-expanded={showNew} disabled={locked} onClick={() => { setShowNew(!showNew); setEditingAgent(null) }}>{showNew ? 'Cancel' : '+ Session'}</button>
      </div>

      <div className="ai-content" ref={contentRef}>
        <div className="ai-sessions">
          {store.sessions.map((s) => (
            <div key={s.id} className="session-chip-wrap">
              <button
                className={`session-chip ${s.id === active?.id ? 'active' : ''}`}
                title={s.title} disabled={locked} onClick={() => void change(() => persist({ ...store, active_id: s.id }))}
              >
                {s.mode === 'group' ? '👥 ' : ''}{s.title}
              </button>
              <button className="link-btn" title="Delete session" disabled={locked} onClick={() => void change(() => deleteSession(s.id))}>×</button>
            </div>
          ))}
        </div>

        {showNew && (
          <div className="sidebar-form stacked ai-config">
            <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Session title" />
            <select value={newMode} onChange={(e) => { setNewMode(e.target.value as 'single' | 'group'); setPickIds([]) }}>
              <option value="single">Single model chat</option>
              <option value="group">Group chat (multi-agent)</option>
            </select>
            <div className="muted small">Pick agents / personas (same model can appear multiple times as different personas):</div>
            {agents.map((a) => (
              <label key={a.id} className="check">
                <input
                  type={newMode === 'single' ? 'radio' : 'checkbox'}
                  name={newMode === 'single' ? 'session-agent' : undefined}
                  disabled={locked || !a.enabled}
                  checked={pickIds.includes(a.id)}
                  onChange={(e) =>
                    setPickIds((ids) => newMode === 'single' ? [a.id] : e.target.checked ? [...ids, a.id] : ids.filter((id) => id !== a.id))
                  }
                />
                <span style={{ color: a.color }}>{a.name}</span>
                <span className="muted">{a.backend || 'api'} · {a.provider}/{a.model}</span>
              </label>
            ))}
            <button className="primary-btn" disabled={locked || !agents.some((agent) => agent.enabled)} onClick={() => void change(createSession)}>Create session</button>
          </div>
        )}

        <div className="agent-list">
          {agents.map((a) => (
            <div key={a.id} className="agent-chip" style={{ borderColor: a.color }}>
              <input
                type="checkbox"
                disabled={locked} aria-label={`Enable ${a.name}`}
                checked={a.enabled}
                onChange={(e) => {
                  const next = agents.map((x) => (x.id === a.id ? { ...x, enabled: e.target.checked } : x))
                  void change(async () => {
                    await api('save_agents', { agents: { agents: next } })
                    setAgents(next)
                  })
                }}
              />
              <span className="agent-name" title={a.name} style={{ color: a.color }}>{a.name}</span>
              <span className="muted">{a.backend || 'api'}</span>
              <button className="link-btn" title="Edit persona" disabled={locked} onClick={() => { setEditingAgent(a); setShowNew(false) }}>✎</button>
              <button className="link-btn" title="Duplicate persona" disabled={locked} onClick={() => void change(() => duplicatePersona(a))}>+</button>
            </div>
          ))}
        </div>

        {editingAgent && (
          <div className="sidebar-form stacked ai-config">
            <div className="section-title">Edit persona</div>
            <input value={editingAgent.name} onChange={(e) => setEditingAgent({ ...editingAgent, name: e.target.value })} placeholder="Name" />
            <input value={editingAgent.role} onChange={(e) => setEditingAgent({ ...editingAgent, role: e.target.value })} placeholder="Role" />
            <input value={editingAgent.provider} onChange={(e) => setEditingAgent({ ...editingAgent, provider: e.target.value })} placeholder="Provider" />
            <input value={editingAgent.model} onChange={(e) => setEditingAgent({ ...editingAgent, model: e.target.value })} placeholder="Model" />
            <select
              value={editingAgent.backend || 'api'}
              onChange={(e) => setEditingAgent({ ...editingAgent, backend: e.target.value as Backend })}
            >
              <option value="api">api</option>
              <option value="openai_compatible">openai_compatible</option>
              <option value="cli">cli</option>
            </select>
            {(editingAgent.backend === 'openai_compatible' || editingAgent.provider === 'custom') && (
              <input
                value={editingAgent.base_url || ''}
                onChange={(e) => setEditingAgent({ ...editingAgent, base_url: e.target.value })}
                placeholder="Base URL (OpenAI-compatible)"
              />
            )}
            {editingAgent.backend === 'cli' && (
              <input
                value={editingAgent.cli_command || ''}
                onChange={(e) => setEditingAgent({ ...editingAgent, cli_command: e.target.value })}
                placeholder='CLI template e.g. codex exec "{{prompt}}"'
              />
            )}
            <textarea
              rows={4}
              value={editingAgent.system_prompt}
              onChange={(e) => setEditingAgent({ ...editingAgent, system_prompt: e.target.value })}
              placeholder="System prompt (different prompts = different Agents)"
            />
            <div className="btn-row">
              <button className="primary-btn" disabled={locked || !editingAgent.name.trim()} onClick={() => void change(savePersona)}>Save persona</button>
              <button onClick={() => setEditingAgent(null)}>Cancel</button>
            </div>
          </div>
        )}

        <div className="chat-log">
          {active?.messages.map((m) => (
            <div key={m.id} className="chat-line">
              <div className="chat-agent" style={{ color: m.role === 'user' ? 'var(--accent)' : undefined }}>
                {m.role === 'user' ? 'You' : m.agent_name || 'Agent'}
              </div>
              <pre>{m.content}</pre>
            </div>
          ))}
          {!active && <div className="muted small" style={{ padding: 8 }}>Create a session to start chatting.</div>}
        </div>

        {edits.length > 0 && (
          <div className="edit-proposals">
            <div className="section-title">Proposed edits</div>
            {edits.map((e) => (
              <button key={e.id} className="edit-item" onClick={() => showDiff(e.path, e.original, e.proposed)}>
                {e.agent_name}: {e.path.split(/[/\\]/).pop()}
              </button>
            ))}
          </div>
        )}

      </div>
      <div className="ai-input">
        <textarea
          ref={promptRef}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={active?.mode === 'group' ? 'Message the group…' : 'Message the model…'}
          rows={3}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault()
              void runRound()
            }
          }}
        />
        <button className="primary-btn" disabled={locked || !active || !prompt.trim()} onClick={() => void runRound()}>
          {busy ? 'Running…' : active?.mode === 'group' ? 'Send group round' : 'Send'}
        </button>
      </div>
    </aside>
  )
}
