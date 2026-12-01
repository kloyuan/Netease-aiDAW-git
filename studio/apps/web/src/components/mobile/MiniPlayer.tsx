import { useEffect, useMemo, useRef } from 'react'
import { fmtTime, songEnergy } from '@shenggao/editor-core'
import { transport } from '../../audio'
import { useClockText, useFrame, usePlaying } from '../../hooks/useTransport'
import { useStudio } from '../../store'
import { PauseIcon, PlayIcon } from '../Icons'

/** 手机端的迷你播放器:播放键 + 整曲能量波形(已播放部分变橙)+ 时间码 */
export function MiniPlayer() {
  const song = useStudio((s) => s.song)
  const playing = usePlaying()
  const cv = useRef<HTMLCanvasElement>(null)
  const drawn = useRef({ bucket: -1, w: 0 })

  // 整曲能量只在工程内容变化时重算
  const energy = useMemo(() => songEnergy(song), [song.tracks, song.mix, song.style, song.bars])

  const draw = (step: number) => {
    const c = cv.current
    if (!c) return
    const W = c.clientWidth
    const H = c.clientHeight
    if (!W || !H) return
    const n = Math.max(24, Math.floor(W / 4))
    const played = step / energy.length
    const bucket = Math.floor(played * n)
    drawn.current = { bucket, w: W }
    const dpr = window.devicePixelRatio || 1
    c.width = Math.round(W * dpr)
    c.height = Math.round(H * dpr)
    const g = c.getContext('2d')!
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, W, H)
    const css = getComputedStyle(document.documentElement)
    const acc = css.getPropertyValue('--acc').trim()
    const ink = css.getPropertyValue('--ink').trim()
    const per = energy.length / n
    for (let i = 0; i < n; i++) {
      let m = 0
      for (let k = Math.floor(i * per); k < Math.floor((i + 1) * per); k++) m = Math.max(m, energy[k]!)
      const h = Math.max(2, Math.min(1, m / 2.2) * H)
      const isPlayed = i / n < played
      g.fillStyle = isPlayed ? acc : ink
      g.globalAlpha = isPlayed ? 1 : 0.28
      g.fillRect(i * (W / n), (H - h) / 2, Math.max(1, W / n - 1.5), h)
    }
    g.globalAlpha = 1
  }

  // 工程变化或尺寸变化时重画
  useEffect(() => {
    draw(transport.getStep())
    const el = cv.current
    if (!el) return
    const ro = new ResizeObserver(() => draw(transport.getStep()))
    ro.observe(el)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [energy])

  // 播放中,已播放部分每走过一格才重画
  useFrame((step) => {
    const c = cv.current
    if (!c || !c.clientWidth) return
    const n = Math.max(24, Math.floor(c.clientWidth / 4))
    if (Math.floor((step / energy.length) * n) !== drawn.current.bucket) draw(step)
  })

  const clock = useClockText<HTMLSpanElement>((step, total) => {
    const s = useStudio.getState().song
    const bar = step >> 4
    const sec = s.sections.find((x) => bar >= x.from && bar < x.to)?.name ?? ''
    return `${fmtTime(step * transport.stepSeconds)} / ${total} · 第 ${bar + 1} 小节 · ${sec}`
  })

  const seek = (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect()
    transport.seek(Math.max(0, Math.min(song.bars - 1, Math.floor(((e.clientX - r.left) / r.width) * song.bars))))
  }

  return (
    <div className="pl">
      <button className="play" type="button" aria-label={playing ? '暂停' : '播放'} onClick={() => transport.toggle()}>
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <div className="plw" onClick={seek}>
        <canvas ref={cv} aria-hidden="true" />
      </div>
      <span className="clock" ref={clock} />
    </div>
  )
}
