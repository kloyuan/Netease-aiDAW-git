import { TRACK_IDS } from './constants'
import type { Note, Song, StyleId, TrackId } from './types'
import { mtof } from './util'

/** 监听状态(静音/独奏)属于会话,不进工程快照,也不进版本树 */
export type Monitor = Record<TrackId, { mute: boolean; solo: boolean }>

export const createMonitor = (): Monitor =>
  Object.fromEntries(TRACK_IDS.map((id) => [id, { mute: false, solo: false }])) as Monitor

/** 打击乐式包络:快起慢落 */
function pluck(gp: AudioParam, t: number, peak: number, decay: number) {
  gp.setValueAtTime(0.0001, t)
  gp.exponentialRampToValueAtTime(peak, t + 0.005)
  gp.exponentialRampToValueAtTime(0.0001, t + decay)
}

/** 持续音包络:渐起,保持,渐收 */
function sustain(gp: AudioParam, t: number, attack: number, peak: number, dur: number) {
  gp.setValueAtTime(0, t)
  gp.linearRampToValueAtTime(peak, t + attack)
  const rel = Math.max(t + attack + 0.01, t + dur * 0.85)
  gp.setValueAtTime(peak, rel)
  gp.linearRampToValueAtTime(0, Math.max(t + dur, rel + 0.03))
}

interface Graph {
  ctx: AudioContext
  comp: DynamicsCompressorNode
  master: GainNode
  bus: Record<TrackId, { gate: GainNode; gain: GainNode; shelf: BiquadFilterNode; meter: AnalyserNode }>
  meter: AnalyserNode
  noise: AudioBuffer
}

/**
 * 音频引擎:Web Audio 合成器 + 混音总线。
 * AudioContext 在第一次 ensure() 时才创建,这样由用户点击触发,满足浏览器自动播放限制。
 */
export class AudioEngine {
  private g: Graph | null = null

  /** 必须在用户手势里调用 */
  ensure(): Graph {
    if (this.g) return this.g
    const Ctor: typeof AudioContext =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new Ctor()
    const comp = ctx.createDynamicsCompressor()
    comp.ratio.value = 3
    const master = ctx.createGain()
    comp.connect(master)
    master.connect(ctx.destination)
    const meter = ctx.createAnalyser()
    meter.fftSize = 1024
    master.connect(meter)

    const bus = {} as Graph['bus']
    TRACK_IDS.forEach((id) => {
      const gate = ctx.createGain()
      const gain = ctx.createGain()
      gate.connect(gain)
      const shelf = ctx.createBiquadFilter()
      shelf.type = 'highshelf'
      shelf.frequency.value = 2800
      gain.connect(shelf)
      shelf.connect(comp)
      const m = ctx.createAnalyser()
      m.fftSize = 1024
      shelf.connect(m)
      bus[id] = { gate, gain, shelf, meter: m }
    })

    const noise = ctx.createBuffer(1, (ctx.sampleRate * 0.4) | 0, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

    this.g = { ctx, comp, master, bus, meter, noise }
    return this.g
  }

  get ready() {
    return this.g !== null
  }

  get currentTime() {
    return this.ensure().ctx.currentTime
  }

  /** 当前输出的峰值电平(0..1)。id 省略时读总输出。引擎未创建时为 0。 */
  level(id?: TrackId): number {
    if (!this.g) return 0
    const node = id ? this.g.bus[id].meter : this.g.meter
    const buf = new Float32Array(node.fftSize)
    node.getFloatTimeDomainData(buf)
    let peak = 0
    for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]!))
    return peak
  }

  /**
   * 立刻切断所有正在响和已排好但还没响的音符(约 30 毫秒淡出),不影响之后新排的音符。
   * 做法:每条轨道的音符先进一个"闸门",切断时把旧闸门淡出丢弃,换上新闸门。
   * 暂停和重新定位时调用,否则铺底等长音会在暂停后继续响好几秒。
   */
  cut() {
    if (!this.g) return
    const { ctx, bus } = this.g
    const now = ctx.currentTime
    TRACK_IDS.forEach((id) => {
      const old = bus[id].gate
      old.gain.cancelScheduledValues(now)
      old.gain.setTargetAtTime(0, now, 0.01)
      setTimeout(() => old.disconnect(), 300)
      const fresh = ctx.createGain()
      fresh.connect(bus[id].gain)
      bus[id].gate = fresh
    })
  }

  resume() {
    return this.ensure().ctx.resume()
  }

  /** 把工程的混音参数和监听状态应用到总线。引擎还没创建时什么也不做。 */
  applyMix(song: Song, mon: Monitor) {
    if (!this.g) return
    const { ctx, comp, master, bus } = this.g
    const now = ctx.currentTime
    const solo = TRACK_IDS.some((id) => mon[id].solo)
    TRACK_IDS.forEach((id) => {
      const m = song.mix[id]
      const on = solo ? mon[id].solo : !mon[id].mute
      bus[id].gain.gain.setTargetAtTime(on ? m.vol : 0, now, 0.02)
      bus[id].shelf.gain.setTargetAtTime(m.bright * 5, now, 0.02)
    })
    comp.threshold.setTargetAtTime(song.master ? -24 : -12, now, 0.05)
    master.gain.setTargetAtTime(song.master ? 0.95 : 0.7, now, 0.05)
  }

  /** 在时间 t 发出一个音符。dur 单位秒。 */
  voice(id: TrackId, n: Note, t: number, dur: number, style: StyleId) {
    const { ctx, bus, noise } = this.ensure()
    const out = bus[id].gate
    const osc = (type: OscillatorType, f: number) => {
      const x = ctx.createOscillator()
      x.type = type
      x.frequency.value = f
      return x
    }
    const G = () => ctx.createGain()

    if (id === 'drums') {
      if (n.p === 'k') {
        const x = osc('sine', 150)
        const g = G()
        x.frequency.setValueAtTime(150, t)
        x.frequency.exponentialRampToValueAtTime(42, t + 0.13)
        pluck(g.gain, t, 0.95 * n.v, 0.32)
        x.connect(g)
        g.connect(out)
        x.start(t)
        x.stop(t + 0.36)
        return
      }
      const hat = n.p === 'h'
      const s = ctx.createBufferSource()
      s.buffer = noise
      const f = ctx.createBiquadFilter()
      f.type = 'highpass'
      f.frequency.value = hat ? 7000 : 1300
      const g = G()
      const hatLevel = style === 'lofi' ? 0.1 : style === 'rock' ? 0.3 : 0.2
      pluck(g.gain, t, hat ? hatLevel * n.v : 0.55 * n.v, hat ? 0.045 : 0.16)
      s.connect(f)
      f.connect(g)
      g.connect(out)
      s.start(t)
      s.stop(t + 0.2)
      if (n.p === 's') {
        const x = osc('triangle', 190)
        const g2 = G()
        pluck(g2.gain, t, 0.3 * n.v, 0.08)
        x.connect(g2)
        g2.connect(out)
        x.start(t)
        x.stop(t + 0.1)
      }
      return
    }

    // 旋律类乐器的音高必然是数字
    const pitch = n.p as number
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'
    const g = G()
    f.connect(g)
    g.connect(out)

    if (id === 'bass') {
      const x = osc(style === 'lofi' ? 'triangle' : 'sawtooth', mtof(pitch))
      f.frequency.value = style === 'rock' ? 1100 : 520
      sustain(g.gain, t, 0.01, 0.42, dur)
      x.connect(f)
      x.start(t)
      x.stop(t + dur + 0.05)
    } else if (id === 'keys') {
      const x = osc(style === 'rock' ? 'square' : 'triangle', mtof(pitch))
      const dec = Math.min(dur, 1.2) + 0.1
      f.frequency.value = style === 'lofi' ? 1400 : 2600
      pluck(g.gain, t, style === 'rock' ? 0.06 : 0.12, dec)
      x.connect(f)
      x.start(t)
      x.stop(t + dec + 0.05)
    } else if (id === 'pad') {
      f.frequency.value = style === 'lofi' ? 700 : 1100
      sustain(g.gain, t, 0.35, 0.05, dur)
      ;[-8, 8].forEach((dt) => {
        const x = osc('sawtooth', mtof(pitch))
        x.detune.value = dt
        x.connect(f)
        x.start(t)
        x.stop(t + dur + 0.05)
      })
    } else {
      // 人声(合成示意):锯齿波加颤音
      const x = osc(style === 'lofi' ? 'triangle' : 'sawtooth', mtof(pitch))
      f.frequency.value = 1700
      f.Q.value = 4
      const lfo = osc('sine', 5.5)
      const lg = G()
      lg.gain.value = 14
      lfo.connect(lg)
      lg.connect(x.detune)
      sustain(g.gain, t, 0.03, 0.13, dur)
      x.connect(f)
      x.start(t)
      lfo.start(t)
      x.stop(t + dur + 0.05)
      lfo.stop(t + dur + 0.05)
    }
  }
}
