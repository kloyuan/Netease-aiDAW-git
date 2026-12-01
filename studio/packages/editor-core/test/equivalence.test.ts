import { describe, expect, it } from 'vitest'
import { TRACK_IDS, barAmps, cost, createDemoSong, generateBar, rng } from '../src'
import type { StyleId } from '../src'
import { proto } from './prototypeRef'

const STYLES: StyleId[] = ['pop', 'lofi', 'rock']

describe('与原型逐项等价', () => {
  it('rng 序列一致', () => {
    for (const seed of [0, 1, 42, 1009, 123456]) {
      const a = rng(seed)
      const b = proto.rng(seed)
      for (let i = 0; i < 50; i++) expect(a()).toBe(b())
    }
  })

  it('示例工程一致(种子、密度、混音)', () => {
    const mine = createDemoSong()
    const ref = proto.initSong()
    expect(mine.bars).toBe(proto.BARS)
    expect(mine.bpm).toBe(ref.bpm)
    TRACK_IDS.forEach((id) => {
      expect(mine.tracks[id].map((c) => [c.seed, c.density])).toEqual(ref.tracks[id]!.map((c) => [c.s, c.d]))
      expect(mine.mix[id]).toEqual(ref.mix[id])
    })
  })

  it('音符生成:5 轨 × 32 小节 × 密度 -1..3 × 3 种风格 全部一致', () => {
    let checked = 0
    TRACK_IDS.forEach((id) => {
      for (let bar = 0; bar < 32; bar++) {
        for (let d = -1; d <= 3; d++) {
          for (const style of STYLES) {
            const seed = (bar + 1) * 7919 + d * 31 + id.length
            const mine = generateBar(id, bar, { seed, density: d }, style)
            const ref = proto.gen(id, bar, { s: seed, d }, style)
            expect(mine).toEqual(ref)
            checked++
          }
        }
      }
    })
    expect(checked).toBe(5 * 32 * 5 * 3)
  })

  it('能量包络 amps 一致', () => {
    const song = createDemoSong()
    const ref = proto.initSong()
    TRACK_IDS.forEach((id) => {
      for (let bar = 0; bar < song.bars; bar++) {
        const c = song.tracks[id][bar]!
        const r = ref.tracks[id]![bar]!
        expect(Array.from(barAmps(id, bar, c, 'pop'))).toEqual(Array.from(proto.amps(id, bar, r, 'pop')))
      }
    })
  })

  it('积分成本一致', () => {
    const cases: [number, number, number][] = [[16, 24, 1], [24, 28, 1], [0, 32, 5], [16, 24, 3], [0, 4, 2], [0, 1, 1]]
    for (const [from, to, n] of cases) {
      const tracks = TRACK_IDS.slice(0, n)
      const mine = cost({ op: 'regenerate', scope: { from, to, tracks }, intent: {}, source: 'chat', parent: 'v1' })
      const ref = proto.cost({ op: 'regenerate', scope: { a: from, b: to, tracks } })
      expect(mine).toBe(ref)
    }
    expect(cost({ op: 'restyle', scope: { from: 0, to: 32, tracks: TRACK_IDS }, intent: { style: 'lofi' }, source: 'chat', parent: 'v1' }))
      .toBe(proto.cost({ op: 'restyle' }))
    expect(cost({ op: 'master', source: 'chat', parent: 'v1' })).toBe(0)
  })
})
