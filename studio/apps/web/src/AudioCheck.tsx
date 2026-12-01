import { useEffect, useRef, useState } from 'react'
import { TRACKS, STEPS_PER_BAR, fmtTime, type TrackId } from '@shenggao/editor-core'
import { engine, monitor, syncMix, transport } from './audio'
import { useStudio } from './store'
import { runSelfTest, type SelfTestResult } from './selftest'

/** Web Audio 验证页:能不能响、响不响、静音独奏音量是否生效。阶段 2 起会演变成真正的顶栏。 */
export function AudioCheck() {
  const song = useStudio((s) => s.song)
  const setMix = useStudio((s) => s.setMix)
  const setMaster = useStudio((s) => s.setMaster)
  const [playing, setPlaying] = useState(false)
  const [, force] = useState(0)
  const [result, setResult] = useState<SelfTestResult | null>(null)
  const [testing, setTesting] = useState(false)
  const clock = useRef<HTMLSpanElement>(null)
  const meters = useRef<Record<string, HTMLElement | null>>({})

  useEffect(() => transport.subscribe(() => setPlaying(transport.playing)), [])
  useEffect(() => { syncMix() }, [song.mix, song.master])

  useEffect(() => {
    let raf = 0
    const frame = () => {
      const step = transport.getStep()
      const t = fmtTime(step * transport.stepSeconds)
      if (clock.current) clock.current.textContent = `${t} · 第 ${(step >> 4) + 1} 小节 · 步 ${step % STEPS_PER_BAR}`
      for (const id of ['master', ...TRACKS.map((x) => x.id)]) {
        const el = meters.current[id]
        if (el) el.style.width = Math.min(100, engine.level(id === 'master' ? undefined : (id as TrackId)) * 100) + '%'
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  // 带 ?selftest 打开时自动运行(供无头浏览器验证,需放开自动播放限制)
  useEffect(() => {
    if (new URLSearchParams(location.search).has('selftest')) void selfTest()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggleMon = (id: TrackId, k: 'mute' | 'solo') => {
    monitor[id][k] = !monitor[id][k]
    syncMix()
    force((n) => n + 1)
  }

  const selfTest = async () => {
    setTesting(true)
    setResult(await runSelfTest())
    setTesting(false)
    force((n) => n + 1)
  }

  const row = { display: 'grid', gridTemplateColumns: '56px 56px 56px 1fr 120px', gap: 12, alignItems: 'center', padding: '6px 0' } as const
  const bar = (id: string, color: string) => (
    <div style={{ height: 8, background: 'var(--lane)', borderRadius: 2, overflow: 'hidden' }}>
      <i ref={(e) => { meters.current[id] = e }} style={{ display: 'block', height: '100%', width: 0, background: color }} />
    </div>
  )

  return (
    <main style={{ padding: 24, maxWidth: 760 }}>
      <h1 style={{ font: '800 19px var(--display)', margin: '0 0 4px' }}>Web Audio 验证</h1>
      <p style={{ font: '500 12px var(--mono)', color: 'var(--mute)', margin: '0 0 16px' }}>
        {song.style} · {song.bpm} BPM · {song.bars} 小节 · 戴上耳机,和原型对比音色与节奏
      </p>

      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
        <button onClick={() => transport.toggle()}>{playing ? '暂停' : '播放'}</button>
        <button onClick={() => transport.stop()}>停止</button>
        <button onClick={() => { transport.seek(16) }}>跳到副歌(第 17 小节)</button>
        <button onClick={() => setMaster(!song.master)} aria-pressed={song.master}>母带 {song.master ? '开' : '关'}</button>
        <span ref={clock} style={{ font: '500 12px var(--mono)', color: 'var(--acc)' }} />
      </div>

      <div style={row}><b>总输出</b><span /><span /><div>{bar('master', 'var(--ink)')}</div><span /></div>
      {TRACKS.map((t) => (
        <div key={t.id} style={row}>
          <b style={{ color: `var(--t-${t.id})` }}>{t.name}</b>
          <button aria-pressed={monitor[t.id].mute} onClick={() => toggleMon(t.id, 'mute')}>静音{monitor[t.id].mute ? ' ✓' : ''}</button>
          <button aria-pressed={monitor[t.id].solo} onClick={() => toggleMon(t.id, 'solo')}>独奏{monitor[t.id].solo ? ' ✓' : ''}</button>
          <div>{bar(t.id, `var(--t-${t.id})`)}</div>
          <label style={{ font: '500 11px var(--mono)' }}>
            音量 <input type="range" min={0} max={1} step={0.05} value={song.mix[t.id].vol} onChange={(e) => setMix(t.id, { vol: +e.target.value })} />
          </label>
        </div>
      ))}

      <div style={{ marginTop: 24 }}>
        <button onClick={selfTest} disabled={testing}>{testing ? '自检中…约 8 秒' : '运行自检'}</button>
        {result && (
          <pre id="selftest" data-pass={String(result.pass)} style={{ font: '12px/1.6 var(--mono)', marginTop: 12 }}>
            {result.lines.join('\n')}
          </pre>
        )}
      </div>
    </main>
  )
}
