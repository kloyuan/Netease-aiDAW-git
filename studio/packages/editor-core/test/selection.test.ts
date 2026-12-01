import { describe, expect, it } from 'vitest'
import { barFromRatio, createDemoSong, dragSelection, lyricSelection, sameScope, sectionSelection } from '../src'

describe('选区', () => {
  it('拖拽框选:方向无关,两端都包含', () => {
    const a = dragSelection({ bar: 16, track: 1 }, { bar: 19, track: 2 })
    const b = dragSelection({ bar: 19, track: 2 }, { bar: 16, track: 1 })
    expect(a).toEqual({ from: 16, to: 20, tracks: ['drums', 'bass'] })
    expect(b).toEqual(a)
  })

  it('单击一格 = 一个小节一条轨', () => {
    expect(dragSelection({ bar: 5, track: 0 }, { bar: 5, track: 0 })).toEqual({ from: 5, to: 6, tracks: ['vocal'] })
  })

  it('点段落选全部轨道,点歌词选人声 4 小节', () => {
    const song = createDemoSong()
    expect(sectionSelection(song.sections[3]!)).toEqual({ from: 16, to: 24, tracks: ['vocal', 'drums', 'bass', 'keys', 'pad'] })
    expect(lyricSelection(song.lyrics[0]!)).toEqual({ from: 4, to: 8, tracks: ['vocal'] })
  })

  it('比例换小节并夹在范围内', () => {
    expect(barFromRatio(0, 32)).toBe(0)
    expect(barFromRatio(0.5, 32)).toBe(16)
    expect(barFromRatio(1, 32)).toBe(31)
    expect(barFromRatio(-0.3, 32)).toBe(0)
    expect(barFromRatio(2, 32)).toBe(31)
  })

  it('sameScope', () => {
    const s = { from: 0, to: 4, tracks: ['drums' as const] }
    expect(sameScope(s, { ...s })).toBe(true)
    expect(sameScope(s, { ...s, to: 5 })).toBe(false)
    expect(sameScope(s, null)).toBe(false)
  })

  it('歌词在示例工程里,且每句 4 小节落在段落内', () => {
    const song = createDemoSong()
    expect(song.lyrics).toHaveLength(6)
    song.lyrics.forEach((l) => expect(l.bar + 4).toBeLessThanOrEqual(song.bars))
  })
})
