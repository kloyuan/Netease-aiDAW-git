import { useEffect, useRef, useState } from 'react'
import { EXAMPLES, useAgent, type Msg } from '../../agent'
import { useStudio } from '../../store'
import { Applied, Candidates, Confirm, Label, Options, Progress, Publish, Suggestion, TextMsg } from './Cards'

function Message({ m }: { m: Msg }) {
  switch (m.kind) {
    case 'text': return <TextMsg m={m} />
    case 'label': return <Label m={m} />
    case 'suggestion': return <Suggestion m={m} />
    case 'options': return <Options m={m} />
    case 'confirm': return <Confirm m={m} />
    case 'progress': return <Progress m={m} />
    case 'cands': return <Candidates m={m} />
    case 'dsp': return <Applied m={m} />
    case 'publish': return <Publish m={m} />
  }
}

export function AgentPanel() {
  const messages = useAgent((s) => s.messages)
  const memory = useAgent((s) => s.memory)
  const run = useAgent((s) => s.run)
  const toggleAgent = useStudio((s) => s.toggleAgent)
  const [text, setText] = useState('')
  const box = useRef<HTMLDivElement>(null)

  // 有新内容时滚到底
  useEffect(() => {
    const el = box.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    setText('')
    run(t)
  }

  return (
    <aside className="ag" id="ag">
      <div className="aghd">
        <div>
          <h2>创作 Agent</h2>
          <p>示例工程,合成占位音色,生成过程为模拟</p>
          <div className="mem">
            记忆
            {memory.map((m) => (
              <span key={m}>{m}</span>
            ))}
          </div>
        </div>
        <button className="agclose" type="button" aria-label="收起 Agent" title="收起" onClick={toggleAgent}>
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M3 1.5 8 6l-5 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      <div className="msgs" ref={box} aria-live="polite">
        {messages.map((m) => (
          <Message key={m.id} m={m} />
        ))}
      </div>
      <div className="comp">
        <div className="chips">
          {EXAMPLES.map((t) => (
            <button key={t} type="button" className="chip" onClick={() => run(t)}>
              {t}
            </button>
          ))}
        </div>
        <form onSubmit={submit}>
          <input value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" placeholder="比如:副歌鼓再密一点" aria-label="告诉 Agent 要改什么" />
          <button className="btn pri" type="submit">发送</button>
        </form>
      </div>
    </aside>
  )
}
