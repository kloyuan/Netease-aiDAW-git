import { useEffect, useRef } from 'react'
import { TRACK_NAME, type TrackId } from '@shenggao/editor-core'
import { useStudio } from '../../store'

/** 轨道头:名称、高频标记、静音/独奏、音量推子 */
export function TrackHead({ id }: { id: TrackId }) {
  const mix = useStudio((s) => s.song.mix[id])
  const mon = useStudio((s) => s.mon[id])
  const setMix = useStudio((s) => s.setMix)
  const toggleMon = useStudio((s) => s.toggleMon)
  const commitSong = useStudio((s) => s.commitSong)
  const slider = useRef<HTMLInputElement>(null)
  const name = TRACK_NAME[id]

  // 拖动过程中实时改音量,松手(原生 change 事件)才存成一个版本
  useEffect(() => {
    const el = slider.current
    if (!el) return
    const onChange = () => commitSong(`${name} 音量 → ${Math.round(+el.value * 100)}%`)
    el.addEventListener('change', onChange)
    return () => el.removeEventListener('change', onChange)
  }, [commitSong, name])

  return (
    <div className="h th rt">
      <div className="nm">
        <i style={{ background: `var(--t-${id})`, color: `var(--t-${id})` }} />
        <b>{name}</b>
        <span className="tg">{mix.bright ? `高频 ${mix.bright > 0 ? '+' : '−'}${Math.abs(mix.bright * 5)} dB` : ''}</span>
      </div>
      <div className="ms">
        <button type="button" title="静音" aria-label={`${name}静音`} aria-pressed={mon.mute} onClick={() => toggleMon(id, 'mute')}>M</button>
        <button type="button" title="独奏" aria-label={`${name}独奏`} aria-pressed={mon.solo} onClick={() => toggleMon(id, 'solo')}>S</button>
      </div>
      <input
        ref={slider}
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={mix.vol}
        aria-label={`${name}音量`}
        onChange={(e) => setMix(id, { vol: +e.target.value })}
      />
    </div>
  )
}
