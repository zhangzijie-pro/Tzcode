import { useEffect, useRef } from 'react'
import Editor, { useMonaco } from '@monaco-editor/react'
import type { editor as MonacoEditor } from 'monaco-editor'
import { useEditorStore, type OpenTab } from '../stores/editorStore'
import { useAppStore } from '../stores/appStore'
import { X } from 'lucide-react'

function DiffPreview({ tab, fontSize, theme }: { tab: OpenTab; fontSize: number; theme: string }) {
  const monaco = useMonaco()
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<MonacoEditor.IStandaloneDiffEditor | null>(null)
  const original = tab.diffOriginal ?? tab.originalContent
  const modified = tab.diffModified ?? tab.content

  useEffect(() => {
    if (!monaco || !host.current) return
    const diff = monaco.editor.createDiffEditor(host.current, {
      readOnly: true,
      renderSideBySideInlineBreakpoint: 520,
      automaticLayout: true,
    })
    const before = monaco.editor.createModel(original)
    const after = monaco.editor.createModel(modified)
    const viewModel = diff.createViewModel({ original: before, modified: after })
    diff.setModel(viewModel)
    editor.current = diff
    return () => {
      editor.current = null
      diff.setModel(null)
      viewModel.dispose()
      diff.dispose()
      before.dispose()
      after.dispose()
    }
  }, [monaco, original, modified])

  useEffect(() => {
    const model = editor.current?.getModel()
    if (!monaco || !model) return
    monaco.editor.setModelLanguage(model.original, tab.language)
    monaco.editor.setModelLanguage(model.modified, tab.language)
    monaco.editor.setTheme(theme)
    editor.current?.updateOptions({ fontSize })
  }, [monaco, original, modified, tab.language, theme, fontSize])

  return <div className="editor-host" ref={host} />
}

export function EditorArea() {
  const tabs = useEditorStore((s) => s.tabs)
  const activePath = useEditorStore((s) => s.activePath)
  const setActive = useEditorStore((s) => s.setActive)
  const closeTab = useEditorStore((s) => s.closeTab)
  const updateContent = useEditorStore((s) => s.updateContent)
  const applyDiff = useEditorStore((s) => s.applyDiff)
  const dismissDiff = useEditorStore((s) => s.dismissDiff)
  const setMonaco = useEditorStore((s) => s.setMonaco)
  const openFolder = useAppStore((s) => s.openFolder)
  const fontSize = useAppStore((s) => s.settings.font_size)
  const theme = useAppStore((s) => s.settings.theme)
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null)

  const active = tabs.find((t) => t.path === activePath) || null
  const monacoTheme = theme.includes('light') ? 'vs' : 'vs-dark'

  useEffect(() => {
    if (activePath) document.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [activePath])

  useEffect(() => {
    const editor = editorRef.current
    if (editor && active?.viewMode === 'edit' && active.revealLine) {
      editor.revealLineInCenter(active.revealLine)
      editor.setPosition({ lineNumber: active.revealLine, column: 1 })
      editor.focus()
    }
  }, [activePath, active?.viewMode, active?.revealLine])

  return (
    <section className="editor-area">
      <div className="tab-bar">
        {tabs.map((t) => (
          <div
            key={t.path}
            className={`tab ${t.path === activePath ? 'active' : ''}`}
            title={t.path}
          >
            <button className="tab-select" aria-current={t.path === activePath} onClick={() => setActive(t.path)}>{t.dirty ? '● ' : ''}{t.name}</button>
            <button
              className="tab-close" title={`Close ${t.name}`}
              onClick={(e) => {
                e.stopPropagation()
                closeTab(t.path)
              }}
            >
              <X size={12} />
            </button>
          </div>
        ))}
      </div>

      {!active && (
        <div className="editor-empty">
          <h1>Tzcode</h1>
          <p>Open a folder and select a file to edit.</p>
          <button className="primary-btn" onClick={() => void openFolder()}>Open Folder</button>
        </div>
      )}

      {active && active.viewMode === 'diff' && (
        <div className="diff-wrap">
          <div className="diff-toolbar">
            <span>{active.diffReadOnly ? 'Git changes' : 'Review proposed changes'}</span>
            <div>
              {!active.diffReadOnly && <button className="primary-btn" onClick={() => void applyDiff(active.path)}>Apply</button>}
              <button onClick={() => dismissDiff(active.path)}>Dismiss</button>
            </div>
          </div>
          <DiffPreview key={active.path} tab={active} theme={monacoTheme} fontSize={fontSize} />
        </div>
      )}

      {active && active.viewMode === 'edit' && (
        <div className="editor-host">
          <Editor
            path={active.path}
            value={active.content}
            language={active.language}
            theme={monacoTheme}
            onChange={(v) => updateContent(active.path, v ?? '')}
            onMount={(editor) => {
              editorRef.current = editor
              setMonaco(editor)
              const line = useEditorStore.getState().tabs.find((tab) => tab.path === active.path)?.revealLine
              if (line) {
                editor.revealLineInCenter(line)
                editor.setPosition({ lineNumber: line, column: 1 })
              }
              editor.focus()
              editor.onDidDispose(() => {
                if (editorRef.current === editor) {
                  editorRef.current = null
                  setMonaco(null)
                }
              })
            }}
            options={{
              fontSize,
              minimap: { enabled: true },
              automaticLayout: true,
              scrollBeyondLastLine: false,
              wordWrap: 'on',
              tabSize: 2,
            }}
          />
        </div>
      )}
    </section>
  )
}
