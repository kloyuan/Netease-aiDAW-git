import { CANDIDATE_LABELS, TRACKS, TRACK_IDS, sameScope, type TrackId } from '@shenggao/editor-core'
import { useAgent, useLocked } from '../../agent'
import { useStudio } from '../../store'
import { useUi } from '../../ui'

const OPACITY = [0.12, 0.35, 0.6, 0.8, 1]

/** 手机端的段落卡片:每段一张,显示各轨密度,选中后可直接局部重生成 */
export function SectionCards() {
  const song = useStudio((s) => s.song)
  const sel = useStudio((s) => s.selection)
  const select = useStudio((s) => s.select)
  const mobileTracks = useUi((s) => s.mobileTracks)
  const setMobileTracks = useUi((s) => s.setMobileTracks)
  const toast = useUi((s) => s.toast)
  const handle = useAgent((s) => s.handle)
  const busy = useAgent((s) => s.busy)
  const pick = useAgent((s) => s.pend?.pick ?? null)
  const hasPend = useAgent((s) => !!s.pend)
  const locked = useLocked()

  const choose = (from: number, to: number) => {
    if (locked) return void toast('请先采用或放弃当前候选')
    select({ from, to, tracks: [...mobileTracks] })
  }

  const toggleTrack = (id: TrackId) => {
    // 读最新的选区而不是渲染时捕获的,连点两下也不会基于过期状态计算
    const sel = useStudio.getState().selection
    if (!sel) return
    const has = sel.tracks.includes(id)
    const next = TRACK_IDS.filter((x) => (x === id ? !has : sel.tracks.includes(x)))
    if (!next.length) return // 至少留一条轨
    select({ ...sel, tracks: next })
    setMobileTracks(next)
  }

  return (
    <div className="scs">
      {song.sections.map((s) => {
        const on = sameScope(sel ? { ...sel, tracks: [] } : null, { ...s, tracks: [] })
        const lyric = song.lyrics.find((l) => l.bar >= s.from && l.bar < s.to)
        const regen = (density: number) =>
          sel && handle({ op: 'regenerate', scope: { from: s.from, to: s.to, tracks: [...sel.tracks] }, intent: { density } }, 'section', '高')
        return (
          <div key={s.from} className={'sc' + (on ? ' on' : '')}>
            <button type="button" className="schd" onClick={() => { if (!on) choose(s.from, s.to) }}>
              <b>{s.name}</b>
              <span>第 {s.from + 1}–{s.to} 小节</span>
              {lyric && <em>“{lyric.text}”</em>}
            </button>
            <div className="st">
              {TRACKS.map((t) => (
                <div key={t.id} title={t.name}>
                  {Array.from({ length: s.to - s.from }, (_, i) => (
                    <i key={i} style={{ background: `var(--t-${t.id})`, opacity: OPACITY[song.tracks[t.id][s.from + i]!.density + 1] }} />
                  ))}
                </div>
              ))}
            </div>
            {on && locked && (
              <div className="sstat">{busy ? '生成中…' : hasPend && pick !== null ? '正在试听候选 ' + CANDIDATE_LABELS[pick] : '候选已就绪'}</div>
            )}
            {on && !locked && sel && (
              <div className="sact">
                <div className="tchips">
                  只改
                  {TRACKS.map((t) => (
                    <button key={t.id} type="button" className="chip tchip" aria-pressed={sel.tracks.includes(t.id)} onClick={() => toggleTrack(t.id)}>
                      {t.name}
                    </button>
                  ))}
                </div>
                <div className="row">
                  <button type="button" className="btn sm pri" onClick={() => regen(0)}>重生成 ×3</button>
                  <button type="button" className="btn sm" onClick={() => regen(1)}>更燃</button>
                  <button type="button" className="btn sm" onClick={() => regen(-1)}>更简</button>
                </div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

