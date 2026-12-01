import { STYLES } from '@shenggao/editor-core'
import { useAgent } from '../agent'
import { useStudio } from '../store'
import { Knob } from './Icons'
import { Transport } from './Transport'

export function TopBar() {
  const song = useStudio((s) => s.song)
  const title = useStudio((s) => s.title)
  const credits = useStudio((s) => s.credits)
  const current = useStudio((s) => s.versions.current)
  const canUndo = useStudio((s) => !!s.versions.nodes.find((n) => n.id === s.versions.current)?.parent)
  const undo = useAgent((s) => s.undo)
  const run = useAgent((s) => s.run)
  const agentOpen = useStudio((s) => s.agentOpen)
  const toggleAgent = useStudio((s) => s.toggleAgent)

  return (
    <header className="top">
      <div className="brand">
        <Knob />
        声稿<small>概念原型</small>
      </div>
      <div className="lcd proj">
        <h1>{title}</h1>
        <span className="vtag">{current}</span>
      </div>
      <Transport />
      <span className="lcd meta">
        {song.bpm} BPM · A 小调 · {STYLES[song.style].name}
        {song.master ? ' · 已母带' : ''}
      </span>
      <span className="sp" />
      <span className="lcd cred">
        <small>积分</small>
        <b>{credits}</b>
      </span>
      <button className="btn sm agtoggle" type="button" aria-pressed={agentOpen} aria-controls="ag" onClick={toggleAgent}>
        Agent
      </button>
      <button className="btn sm" type="button" disabled={!canUndo} onClick={undo}>
        撤销
      </button>
      <button className="btn sm pri" type="button" onClick={() => run('发布当前版本')}>
        发布
      </button>
    </header>
  )
}
