import { TRACKS, type TrackId } from '@shenggao/editor-core'
import { engine, syncMix, transport } from './audio'
import { useStudio } from './store'

export interface SelfTestResult {
  pass: boolean
  lines: string[]
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const ids = TRACKS.map((t) => t.id)
const setMon = (id: TrackId, k: 'mute' | 'solo', v: boolean) =>
  useStudio.setState((s) => ({ mon: { ...s.mon, [id]: { ...s.mon[id], [k]: v } } }))

/** 在一个时间窗内采样,返回每条轨道和总输出的峰值 */
async function sample(ms: number) {
  const peak: Record<string, number> = { master: 0 }
  ids.forEach((id) => (peak[id] = 0))
  const end = performance.now() + ms
  while (performance.now() < end) {
    peak.master = Math.max(peak.master!, engine.level())
    ids.forEach((id) => (peak[id] = Math.max(peak[id]!, engine.level(id))))
    await wait(20)
  }
  return peak
}

const f = (n: number) => n.toFixed(3)
const SIGNAL = 0.005 // 高于此值视为"有声"
const SILENT = 0.001 // 低于此值视为"无声"

/**
 * 自动检查 Web Audio 链路:
 * 1. 从副歌(5 轨都有内容)开始播放,每条轨道和总输出都应有信号
 * 2. 静音鼓,鼓电平应归零,其他轨不受影响
 * 3. 独奏贝斯,其他轨应归零
 * 4. 暂停后声音应立刻停止
 * 5. 暂停后再播放应能出声
 * 6. 播放中跳转,旧位置的尾音被切掉
 */
export async function runSelfTest(): Promise<SelfTestResult> {
  const lines: string[] = []
  let pass = true
  const check = (ok: boolean, msg: string) => {
    lines.push((ok ? '通过  ' : '失败  ') + msg)
    if (!ok) pass = false
  }
  ids.forEach((id) => { setMon(id, 'mute', false); setMon(id, 'solo', false) })

  transport.stop()
  transport.seek(16)
  transport.play()
  syncMix()
  await wait(500)

  const a = await sample(2500)
  lines.push('阶段 1 全部播放: ' + [...['master', ...ids]].map((k) => `${k}=${f(a[k]!)}`).join(' '))
  check(a.master! > SIGNAL, '总输出有信号')
  ids.forEach((id) => check(a[id]! > SIGNAL, `${id} 有信号`))

  setMon('drums', 'mute', true)
  syncMix()
  await wait(300)
  const b = await sample(1500)
  lines.push('阶段 2 静音鼓: ' + ids.map((k) => `${k}=${f(b[k]!)}`).join(' '))
  check(b.drums! < SILENT, '静音后鼓归零')
  check(b.bass! > SIGNAL, '静音鼓不影响贝斯')

  setMon('drums', 'mute', false)
  setMon('bass', 'solo', true)
  syncMix()
  await wait(300)
  const c = await sample(1500)
  lines.push('阶段 3 独奏贝斯: ' + ids.map((k) => `${k}=${f(c[k]!)}`).join(' '))
  check(c.bass! > SIGNAL, '独奏的贝斯有信号')
  ids.filter((id) => id !== 'bass').forEach((id) => check(c[id]! < SILENT, `独奏时 ${id} 归零`))

  setMon('bass', 'solo', false)
  syncMix()
  transport.pause()
  await wait(500)
  const d = await sample(300)
  lines.push(`阶段 4 暂停后 0.5 秒: master=${f(d.master!)}`)
  check(d.master! < SILENT, '暂停后声音立刻停止(不拖尾)')

  // 暂停后再播放,应当能重新出声(闸门没有把后面的音符一起切掉)
  transport.play()
  await wait(400)
  const e = await sample(1500)
  lines.push(`阶段 5 再次播放: master=${f(e.master!)}`)
  check(e.master! > SIGNAL, '暂停后再播放能重新出声')

  // 播放中跳转:旧位置的尾音应被切掉,新位置照常出声
  transport.seek(0)
  await wait(300)
  const g = await sample(800)
  lines.push(`阶段 6 播放中跳到第 1 小节(前奏无鼓无人声): drums=${f(g.drums!)} vocal=${f(g.vocal!)} pad=${f(g.pad!)}`)
  check(g.drums! < SILENT && g.vocal! < SILENT, '跳转后旧位置的鼓和人声被切掉')
  check(g.pad! > SIGNAL, '跳转后新位置的铺底出声')
  transport.pause()
  await wait(300)

  transport.stop()
  lines.push(pass ? '\n结论: 全部通过' : '\n结论: 有失败项')
  return { pass, lines }
}

export type { TrackId }
