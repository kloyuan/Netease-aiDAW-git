import { STEPS_PER_BAR, TRACK_IDS } from './constants'
import type { AudioEngine } from './engine'
import { generateBar } from './notes'
import type { Song } from './types'

type Timer = ReturnType<typeof setInterval>

/**
 * 走带:提前一小段时间把音符排进 Web Audio 时钟(look-ahead 调度)。
 * 不依赖 DOM,UI 通过 getStep() 在自己的动画帧里读取播放位置。
 */
export class Transport {
  private timer: Timer | null = null
  private playing_ = false
  private gstep = 0
  private nextT = 0
  private queue: { g: number; t: number }[] = []
  private pos = 0
  private loop_: [number, number]
  private listeners = new Set<() => void>()

  constructor(
    private engine: AudioEngine,
    private getSong: () => Song,
  ) {
    this.loop_ = [0, getSong().bars]
  }

  get playing() {
    return this.playing_
  }

  get loop(): readonly [number, number] {
    return this.loop_
  }

  /** 每个 16 分音符的时长(秒) */
  get stepSeconds() {
    return 60 / this.getSong().bpm / 4
  }

  /** 订阅播放状态变化(播放/暂停)。返回取消订阅函数。 */
  subscribe(fn: () => void) {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }

  private emit() {
    this.listeners.forEach((f) => f())
  }

  /** 当前播放位置(16 分音符步数)。播放中会根据音频时钟推进。 */
  getStep() {
    if (this.playing_) {
      const now = this.engine.currentTime
      while (this.queue.length > 1 && this.queue[1]!.t <= now) this.queue.shift()
      if (this.queue[0] && this.queue[0].t <= now) this.pos = this.queue[0].g
    }
    return this.pos
  }

  /** 必须由用户手势触发(首次会创建 AudioContext) */
  play(from?: number) {
    this.engine.ensure()
    void this.engine.resume()
    this.engine.cut() // 重新定位时丢掉旧位置还没响完的音符
    if (this.timer) clearInterval(this.timer)
    this.playing_ = true
    this.gstep = from ?? this.pos
    this.nextT = this.engine.currentTime + 0.06
    this.queue = []
    this.timer = setInterval(() => this.tick(), 25)
    this.tick()
    this.emit()
  }

  pause() {
    this.pos = this.getStep()
    this.playing_ = false
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.engine.cut()
    this.emit()
  }

  toggle() {
    if (this.playing_) this.pause()
    else this.play()
  }

  /** 跳到某小节开头(从 0 起) */
  seek(bar: number) {
    this.pos = bar * STEPS_PER_BAR
    if (this.playing_) this.play(this.pos)
  }

  stop() {
    this.pause()
    this.pos = this.loop_[0] * STEPS_PER_BAR
  }

  setLoop(from: number, to: number) {
    this.loop_ = [from, to]
  }

  private tick() {
    const song = this.getSong()
    const spb = this.stepSeconds
    const [lo, hi] = this.loop_
    while (this.nextT < this.engine.currentTime + 0.12) {
      if (this.gstep < lo * STEPS_PER_BAR || this.gstep >= hi * STEPS_PER_BAR) this.gstep = lo * STEPS_PER_BAR
      const bar = this.gstep >> 4
      const st = this.gstep & 15
      // lo-fi 的摇摆:奇数步推后一点
      const swing = song.style === 'lofi' && st % 2 ? spb * 0.2 : 0
      TRACK_IDS.forEach((id) => {
        const cell = song.tracks[id][bar]
        if (!cell) return
        generateBar(id, bar, cell, song.style).forEach((n) => {
          if (n.st === st) this.engine.voice(id, n, this.nextT + swing, n.len * spb, song.style)
        })
      })
      this.queue.push({ g: this.gstep, t: this.nextT })
      this.nextT += spb
      this.gstep++
    }
  }
}
