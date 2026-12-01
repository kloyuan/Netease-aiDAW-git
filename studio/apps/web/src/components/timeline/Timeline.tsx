import { useRef } from 'react'
import {
  STEPS_PER_BAR,
  TRACKS,
  barFromRatio,
  dragSelection,
  inSelection,
  lyricSelection,
  sectionSelection,
  type Scope,
} from '@shenggao/editor-core'
import { CANDIDATE_LABELS } from '@shenggao/editor-core'
import { transport } from '../../audio'
import { useAgent, useLocked } from '../../agent'
import { useFrame } from '../../hooks/useTransport'
import { isMobile, useUi } from '../../ui'
import { useStudio } from '../../store'
import { LaneCanvas } from './LaneCanvas'
import { TrackHead } from './TrackHead'

const pct = (n: number) => `${n * 100}%`

export function Timeline() {
  const song = useStudio((s) => s.song)
  const sel = useStudio((s) => s.selection)
  const select = useStudio((s) => s.select)
  const { bars } = song
  const locked = useLocked()
  const busy = useAgent((s) => s.busy)
  const preview = useAgent((s) => s.pend?.pick ?? null)

  const lanes = useRef<HTMLDivElement>(null)
  const rows = useRef<(HTMLDivElement | null)[]>([])
  const playhead = useRef<HTMLDivElement>(null)
  const drag = useRef<{ bar: number; track: number } | null>(null)

  useFrame((step) => {
    if (playhead.current) playhead.current.style.left = pct(step / (bars * STEPS_PER_BAR))
  })

  const barAt = (x: number) => {
    const r = lanes.current!.getBoundingClientRect()
    return barFromRatio((x - r.left) / r.width, bars)
  }
  /** 鼠标在哪条轨道上:取顶边不超过鼠标的最后一行 */
  const trackAt = (y: number) => {
    let best = 0
    rows.current.forEach((el, i) => {
      if (el && y >= el.getBoundingClientRect().top) best = i
    })
    return best
  }

  const onPointerDown = (e: React.PointerEvent) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-track]')
    if (!row || locked) return
    e.preventDefault()
    lanes.current!.setPointerCapture(e.pointerId)
    drag.current = { bar: barAt(e.clientX), track: Number(row.dataset.track) }
    select(dragSelection(drag.current, drag.current))
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current) return
    select(dragSelection(drag.current, { bar: barAt(e.clientX), track: trackAt(e.clientY) }))
  }
  const endDrag = () => {
    drag.current = null
  }

  const pick = (s: Scope) => {
    if (locked) {
      if (isMobile()) useUi.getState().toast('请先采用或放弃当前候选')
      return
    }
    select(s)
  }

  return (
    <div className="tlw">
      <div className="tl">
        <div className="heads">
          <div className="h r1">小节</div>
          <div className="h r2">段落</div>
          <div className="h r3">歌词</div>
          {TRACKS.map((t) => (
            <TrackHead key={t.id} id={t.id} />
          ))}
        </div>

        <div className="lanes" ref={lanes} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}>
          <div className="ln r1 ruler" onClick={(e) => transport.seek(barAt(e.clientX))}>
            {Array.from({ length: Math.ceil(bars / 4) }, (_, i) => (
              <span key={i} style={{ left: pct((i * 4) / bars) }}>
                {i * 4 + 1}
              </span>
            ))}
          </div>

          <div className="ln r2">
            {song.sections.map((s) => (
              <button
                key={s.from}
                type="button"
                className="blk"
                style={{ left: `calc(${pct(s.from / bars)} + 2px)`, width: `calc(${pct((s.to - s.from) / bars)} - 4px)` }}
                onClick={() => pick(sectionSelection(s))}
              >
                {s.name}
              </button>
            ))}
          </div>

          <div className="ln r3 lyrs">
            {song.lyrics.map((l) => (
              <button
                key={l.bar}
                type="button"
                className="blk"
                title={l.text}
                style={{ left: `calc(${pct(l.bar / bars)} + 2px)`, width: `calc(${pct(4 / bars)} - 4px)` }}
                onClick={() => pick(lyricSelection(l))}
              >
                {l.text}
              </button>
            ))}
          </div>

          {TRACKS.map((t, i) => (
            <div key={t.id} className="ln trk rt" data-track={i} ref={(el) => { rows.current[i] = el }}>
              <LaneCanvas id={t.id} cells={song.tracks[t.id]} bars={bars} style={song.style} />
              {inSelection(sel, t.id) && sel && (
                <div className={'sel' + (busy ? ' busy' : '')} style={{ left: pct(sel.from / bars), width: pct((sel.to - sel.from) / bars) }}>
                  <em>{busy ? '生成中…' : preview !== null ? '预览 ' + CANDIDATE_LABELS[preview] : ''}</em>
                </div>
              )}
            </div>
          ))}

          <div className="ph" ref={playhead} />
        </div>
      </div>
    </div>
  )
}

