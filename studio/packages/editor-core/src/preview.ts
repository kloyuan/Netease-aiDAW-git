import type { Candidate } from './backend'
import type { AudioEngine } from './engine'

/**
 * 候选音频试听:后端返回的是整段分轨/混合音频(选区前后各带几小节上下文),
 * 这里只在选区那几小节里循环,A/B 切换时保持在循环里的同一位置。
 */

export interface PreviewWindow {
  /** 循环起点,秒(在音频内) */
  start: number
  /** 循环终点,秒 */
  end: number
}

/**
 * 从 timing 算出选区在音频里的循环区间。
 * barCount 是选区的小节数。没有 timing 时整段循环。
 */
export function previewWindow(timing: Candidate['timing'], barCount: number, duration: number): PreviewWindow {
  if (!timing || timing.bars.length === 0) return { start: 0, end: duration }
  const first = timing.bars.findIndex(([s]) => s >= timing.bars_start_offset_ms - 1)
  const i = first < 0 ? 0 : first
  const last = Math.min(i + Math.max(1, barCount) - 1, timing.bars.length - 1)
  const start = timing.bars[i]![0] / 1000
  const end = Math.min(timing.bars[last]![1] / 1000, duration)
  return end > start ? { start, end } : { start: 0, end: duration }
}

/** 循环里的位置(秒)。elapsed 是开始播放后经过的时间 */
export const loopPosition = (elapsed: number, w: PreviewWindow) => {
  const len = w.end - w.start
  return len > 0 ? ((elapsed % len) + len) % len : 0
}

type Fetcher = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }>

export class PreviewPlayer {
  private cache = new Map<string, Promise<AudioBuffer>>()
  private cur: { src: AudioBufferSourceNode; out: GainNode; w: PreviewWindow; t0: number } | null = null
  /** 只认最后一次 play,避免快速切换时旧的加载结果覆盖新的 */
  private seq = 0

  constructor(
    private engine: AudioEngine,
    private fetcher: Fetcher = (u, i) => fetch(u, i),
  ) {}

  get playing() {
    return !!this.cur
  }

  /** 当前循环里的位置(秒);没在播返回 0 */
  position(): number {
    if (!this.cur) return 0
    return loopPosition(this.engine.ensure().ctx.currentTime - this.cur.t0, this.cur.w)
  }

  /** 预先下载并解码,用户点之前就可以调用 */
  load(url: string, signal?: AbortSignal): Promise<AudioBuffer> {
    let p = this.cache.get(url)
    if (!p) {
      p = (async () => {
        const r = await this.fetcher(url, { signal })
        if (!r.ok) throw new Error(`候选音频加载失败(${r.status})`)
        return this.engine.ensure().ctx.decodeAudioData(await r.arrayBuffer())
      })()
      p.catch(() => this.cache.delete(url)) // 失败不缓存,允许重试
      this.cache.set(url, p)
    }
    return p
  }

  /**
   * 播放候选的选区循环。已经在播时,从当前位置无缝切过去(A/B 对比)。
   * 返回 false 表示被后来的 play/stop 取代了。
   */
  async play(c: Candidate, barCount: number): Promise<boolean> {
    if (!c.preview_url) throw new Error('这个候选没有音频')
    const mine = ++this.seq
    const { ctx, master } = this.engine.ensure()
    await ctx.resume()
    const buf = await this.load(c.preview_url)
    if (mine !== this.seq) return false

    const w = previewWindow(c.timing, barCount, buf.duration)
    const pos = this.cur ? this.position() : 0
    const now = ctx.currentTime
    this.fadeOut(now)

    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    src.loopStart = w.start
    src.loopEnd = w.end
    const out = ctx.createGain()
    out.gain.setValueAtTime(0, now)
    out.gain.linearRampToValueAtTime(1, now + 0.015)
    src.connect(out).connect(master)
    const offset = w.start + Math.min(pos, w.end - w.start - 0.001)
    src.start(now, offset)
    this.cur = { src, out, w, t0: now - (offset - w.start) }
    return true
  }

  stop() {
    this.seq++
    if (!this.cur) return
    this.fadeOut(this.engine.ensure().ctx.currentTime)
    this.cur = null
  }

  private fadeOut(now: number) {
    const c = this.cur
    if (!c) return
    c.out.gain.cancelScheduledValues(now)
    c.out.gain.setValueAtTime(c.out.gain.value, now)
    c.out.gain.linearRampToValueAtTime(0, now + 0.015)
    c.src.stop(now + 0.03)
    this.cur = null
  }
}
