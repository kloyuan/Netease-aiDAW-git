import { CANDIDATE_LABELS, ROUTE, LEVEL, describeOp, toJSON, type Op } from '@shenggao/editor-core'
import { useRef } from 'react'
import { useAgent, type Msg } from '../../agent'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useStudio } from '../../store'

type Of<K extends Msg['kind']> = Extract<Msg, { kind: K }>

const Badges = ({ items }: { items: [string, string?][] }) => (
  <div className="bd">
    {items.map(([t, k]) => (
      <span key={t} className={k}>{t}</span>
    ))}
  </div>
)

/** 每条指令都能看到发给后端的 JSON,让"Agent 做了什么"透明 */
const JsonBox = ({ op }: { op: Op }) => {
  const mobile = useIsMobile()
  return (
    <details>
      <summary>编辑指令 JSON</summary>
      <pre>{JSON.stringify(toJSON(op, mobile ? 'app' : 'desktop'), null, 2)}</pre>
    </details>
  )
}

const badgesFor = (op: Op, extra: [string, string?][]): [string, string?][] => [
  [ROUTE[op.op]!.label, ROUTE[op.op]!.kind],
  [LEVEL[op.op]!],
  ...extra,
]

export function TextMsg({ m }: { m: Of<'text'> }) {
  return <div className={m.who === 'user' ? 'm u' : 'm'}>{m.text}</div>
}

export function Label({ m }: { m: Of<'label'> }) {
  return <div className="lbl">{m.text}</div>
}

export function Suggestion({ m }: { m: Of<'suggestion'> }) {
  const run = useAgent((s) => s.runSuggestion)
  return (
    <div className="card sug">
      <h3>{m.title}</h3>
      <div className="note">{m.why}</div>
      <div className="row">
        <button type="button" className="btn sm pri" disabled={m.done} onClick={() => run(m.id)}>
          {m.done ? '已执行' : m.label}
        </button>
      </div>
    </div>
  )
}

export function Options({ m }: { m: Of<'options'> }) {
  const pick = useAgent((s) => s.pickOption)
  return (
    <div className="card">
      <div className={m.tone === 'note' ? 'note' : ''}>{m.text}</div>
      <div className="chips">
        {m.options.map((o, i) => (
          <button key={o.label} type="button" className={'chip' + (m.picked === i ? ' on' : '')} disabled={m.picked !== null} onClick={() => pick(m.id, i)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function Confirm({ m }: { m: Of<'confirm'> }) {
  const song = useStudio((s) => s.song)
  const cur = useStudio((s) => s.versions.current)
  const confirm = useAgent((s) => s.confirm)
  const cancel = useAgent((s) => s.cancelConfirm)
  const { op } = m
  const done = m.state !== 'open'
  return (
    <div className="card">
      <h3>{describeOp(song, op)}</h3>
      <Badges items={badgesFor(op, [['意图置信度：' + m.conf]])} />
      <div className="note">{op.op === 'restyle' ? '保持不变：歌词、段落结构' : '保持不变：速度、调性、选区外的所有内容'}</div>
      {op.op === 'restyle' && <div className="note warn">会重做全部 5 条轨道。当前 {cur} 会留在版本树里，随时可以回去。</div>}
      {m.conf === '中' && <div className="note">没指定轨道，默认只改伴奏，人声不动。</div>}
      <div className="row">
        <button type="button" className="btn sm pri" disabled={done} onClick={() => confirm(m.id)}>
          {op.op === 'restyle' ? '确认重做整首' : '执行'}
        </button>
        <button type="button" className="btn sm" disabled={done} onClick={() => cancel(m.id)}>取消</button>
      </div>
      <JsonBox op={op} />
    </div>
  )
}

export function Progress({ m }: { m: Of<'progress'> }) {
  const mobile = useIsMobile()
  return (
    <div className="card">
      <h3>生成中 · 低质量预览</h3>
      <div className="note">{ROUTE[m.op.op]!.label} · 3 个候选{mobile ? ' · 可以离开，完成后会推送通知' : ''}</div>
      <div className="prog"><i style={{ animationDuration: m.dur + 'ms' }} /></div>
    </div>
  )
}

export function Candidates({ m }: { m: Of<'cands'> }) {
  const song = useStudio((s) => s.song)
  const pick = useAgent((s) => s.pickCandidate)
  const adopt = useAgent((s) => s.adopt)
  const discard = useAgent((s) => s.discard)
  const loading = useAgent((s) => s.loading)
  const open = m.state === 'open'
  const mobile = useIsMobile()
  // 手机上左右滑动切换候选:向左滑到下一个,向右滑到上一个
  const startX = useRef<number | null>(null)
  const onUp = (e: React.PointerEvent) => {
    if (startX.current === null || !open) return
    const dx = e.clientX - startX.current
    startX.current = null
    if (Math.abs(dx) > 40) pick(m.id, Math.max(0, Math.min(2, (m.pick ?? (dx < 0 ? -1 : 1)) + (dx < 0 ? 1 : -1))))
  }
  return (
    <div className="card">
      <h3>3 个候选 · {describeOp(song, m.op)}</h3>
      {m.qcFail && <div className="note">质检：候选 C 在选区边界能量跳变，接缝未通过，已自动重生成替补。</div>}
      <div className="cands" onPointerDown={(e) => { startX.current = e.clientX }} onPointerUp={onUp} onPointerCancel={() => { startX.current = null }}>
        {CANDIDATE_LABELS.map((l, i) => (
          <button key={l} type="button" className="cand" aria-pressed={m.pick === i} disabled={!open} onClick={() => pick(m.id, i)}>
            {l}
          </button>
        ))}
      </div>
      <div className="note">{mobile ? '点或左右滑动切换 A / B / C，在原位置循环试听。' : '点 A / B / C 在原位置循环试听，切换无缝。'}</div>
      <div className="row">
        <button type="button" className="btn sm pri" disabled={!open || m.pick === null} onClick={() => adopt(m.id)}>采用所选</button>
        <button type="button" className="btn sm" disabled={!open} onClick={() => discard(m.id)}>都不要，放弃</button>
      </div>
      {open && loading && <div className="note">正在加载试听音频…</div>}
      {m.state === 'adopting' && <div className="note">渲染高质量版本…</div>}
      {m.state === 'adopted' && <div className="note">已采用候选 {CANDIDATE_LABELS[m.pick!]}，存为 {m.adoptedId}。</div>}
    </div>
  )
}

export function Applied({ m }: { m: Of<'dsp'> }) {
  const song = useStudio((s) => s.song)
  const undo = useAgent((s) => s.undoDsp)
  return (
    <div className="card">
      <h3>已应用：{describeOp(song, m.op)}</h3>
      <Badges items={badgesFor(m.op, [])} />
      <div className="note">确定性处理，毫秒级生效，不调用生成模型。已存为 {m.vid}。</div>
      <div className="row">
        <button type="button" className="btn sm" disabled={m.undone} onClick={() => undo(m.id)}>撤销</button>
      </div>
      <JsonBox op={m.op} />
    </div>
  )
}

export function Publish({ m }: { m: Of<'publish'> }) {
  const confirm = useAgent((s) => s.confirmPublish)
  const cancel = useAgent((s) => s.cancelPublish)
  const done = m.state !== 'open'
  return (
    <div className="card">
      <h3>发布 {m.version} 到平台</h3>
      <Badges items={[['发行接口', 'full'], ['L2 强确认']]} />
      <div className="note warn">对外且不可逆。将提交：成品音频、分轨、歌词、元数据和 AI 生成标识。</div>
      <div className="row">
        <button type="button" className="btn sm pri" disabled={done} onClick={() => confirm(m.id)}>确认发布（演示）</button>
        <button type="button" className="btn sm" disabled={done} onClick={() => cancel(m.id)}>取消</button>
      </div>
    </div>
  )
}
