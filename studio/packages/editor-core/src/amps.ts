import { generateBar } from './notes'
import { STEPS_PER_BAR } from './constants'
import type { Cell, Song, StyleId, TrackId } from './types'
import { TRACK_IDS } from './constants'

/** 一小节 16 步的能量包络(0..1),用于画波形 */
export function barAmps(id: TrackId, bar: number, cell: Cell, style: StyleId): Float32Array {
  const a = new Float32Array(STEPS_PER_BAR)
  generateBar(id, bar, cell, style).forEach((n) => {
    const tail = id === 'drums' ? (n.p === 'k' ? 3 : 1) : n.len
    const w =
      id === 'drums' ? (n.p === 'h' ? 0.35 : n.p === 's' ? 0.8 : 1) : id === 'keys' ? 0.4 : id === 'pad' ? 0.35 : 0.9
    for (let k = 0; k < tail && n.st + k < STEPS_PER_BAR; k++) {
      const dec = id === 'pad' ? 0.75 : id === 'drums' ? Math.exp(-k * 0.9) : Math.exp(-k * 0.35)
      a[n.st + k]! += n.v * dec * w
    }
  })
  for (let i = 0; i < STEPS_PER_BAR; i++) a[i] = Math.min(1, a[i]!)
  return a
}

/** 整曲所有轨道按音量叠加的能量曲线(每步一个值),用于手机端迷你波形 */
export function songEnergy(song: Song): Float32Array {
  const sum = new Float32Array(song.bars * STEPS_PER_BAR)
  TRACK_IDS.forEach((id) => {
    for (let b = 0; b < song.bars; b++) {
      const cell = song.tracks[id][b]!
      if (cell.density < 0) continue
      const a = barAmps(id, b, cell, song.style)
      for (let i = 0; i < STEPS_PER_BAR; i++) sum[b * STEPS_PER_BAR + i]! += a[i]! * song.mix[id].vol
    }
  })
  return sum
}
