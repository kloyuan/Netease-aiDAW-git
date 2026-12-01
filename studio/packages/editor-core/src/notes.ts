import { CHORDS, PENTATONIC } from './constants'
import { rng } from './rng'
import type { Cell, Note, StyleId, TrackId } from './types'
import { clamp } from './util'

const cache = new Map<string, Note[]>()

/**
 * 能力层(模拟):由种子与密度确定性地生成一小节的音符。
 * 结果只取决于 (轨道, 小节%4, seed, density, 风格),所以可以缓存。
 */
export function generateBar(id: TrackId, bar: number, cell: Cell, style: StyleId): Note[] {
  const key = `${id}|${bar % 4}|${cell.seed}|${cell.density}|${style}`
  const hit = cache.get(key)
  if (hit) return hit

  const o: Note[] = []
  const d = cell.density
  const ch = CHORDS[bar % 4]!
  const r = rng(cell.seed * 7919 + (bar % 4) * 31 + id.length)

  if (d >= 0) {
    if (id === 'drums') {
      const kicks = new Set([[0, 8], [0, 8, 10], [0, 3, 8, 10], [0, 3, 6, 8, 10, 14]][d]!)
      if (r() < 0.5) kicks.add([7, 11, 13, 15][(r() * 4) | 0]!)
      kicks.forEach((st) => o.push({ st, len: 1, p: 'k', v: 1 }))
      ;[4, 12].forEach((st) => o.push({ st, len: 1, p: 's', v: 1 }))
      if (d >= 2 && r() < 0.6) o.push({ st: 15, len: 1, p: 's', v: 0.35 })
      for (let st = 0; st < 16; st++) {
        const on =
          d === 0 ? st % 4 === 2 : d === 1 ? st % 2 === 0 : d === 2 ? st % 2 === 0 || r() < 0.35 : true
        if (on) o.push({ st, len: 1, p: 'h', v: st % 4 === 0 ? 0.9 : 0.6 })
      }
    } else if (id === 'bass') {
      const P = [[0], [0, 8], [0, 6, 8, 14], [0, 3, 6, 8, 10, 14]][d]!
      const root = ch[0]! - 24
      P.forEach((st, i) => {
        const x = r()
        o.push({ st, len: (P[i + 1] ?? 16) - st, p: x < 0.6 ? root : x < 0.8 ? root + 12 : root + 7, v: 1 })
      })
    } else if (id === 'keys') {
      const P = [[0], [0, 8], [0, 3, 6, 10, 12], [0, 2, 4, 6, 8, 10, 12, 14]][d]!
      const inv = r() < 0.5
      P.forEach((st, i) => {
        const len = Math.min((P[i + 1] ?? 16) - st, 8)
        ch.forEach((p, j) => o.push({ st, len, p: p + (inv && j === 0 ? 12 : 0), v: 0.55 }))
      })
    } else if (id === 'pad') {
      ch.forEach((p) => o.push({ st: 0, len: 16, p, v: 0.4 }))
    } else {
      // 人声旋律:五声音阶上的随机游走
      let ix = 2 + ((r() * 4) | 0)
      for (let st = 0; st < 16; st += 2) {
        if (r() < 0.38 + 0.16 * d) {
          ix = clamp(ix + ((r() * 5) | 0) - 2, 0, PENTATONIC.length - 1)
          const len = st < 14 && r() < 0.4 ? 4 : 2
          o.push({ st, len, p: PENTATONIC[ix]!, v: 1 })
          if (len === 4) st += 2
        }
      }
    }
  }
  cache.set(key, o)
  return o
}
