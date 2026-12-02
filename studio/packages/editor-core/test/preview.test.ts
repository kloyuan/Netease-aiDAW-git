import { describe, expect, it } from 'vitest'
import { loopPosition, previewWindow } from '../src'

const bars = (n: number): [number, number][] => Array.from({ length: n }, (_, i) => [i * 2500, (i + 1) * 2500])
// 选区 8 小节,前后各 2 小节上下文 → 音频共 12 小节,选区从第 3 小节(索引 2)开始
const timing = { bpm: 96, bars_start_offset_ms: 5000, bars: bars(12) }

describe('previewWindow', () => {
  it('只循环选区,不含前后的上下文', () => {
    expect(previewWindow(timing, 8, 30)).toEqual({ start: 5, end: 25 })
  })
  it('选区在歌曲开头:没有前置上下文', () => {
    expect(previewWindow({ bpm: 96, bars_start_offset_ms: 0, bars: bars(10) }, 8, 25)).toEqual({ start: 0, end: 20 })
  })
  it('选区小节数超出音频时截到末尾', () => {
    expect(previewWindow(timing, 99, 30).end).toBe(30)
  })
  it('音频比 timing 短时不越界', () => {
    expect(previewWindow(timing, 8, 12).end).toBe(12)
  })
  it('没有 timing:整段循环', () => {
    expect(previewWindow(undefined, 4, 7)).toEqual({ start: 0, end: 7 })
  })
})

describe('loopPosition', () => {
  const w = { start: 5, end: 25 }
  it('循环内回绕', () => {
    expect(loopPosition(3, w)).toBe(3)
    expect(loopPosition(20, w)).toBe(0)
    expect(loopPosition(23.5, w)).toBeCloseTo(3.5)
  })
})
