import { TRACKS, type Song, type TrackId, type Cell, type Mix } from '@shenggao/editor-core'

// 与原型一致的示例工程《夏夜未眠》:32 小节,6 个段落
const SECTIONS = [
  { name: '前奏', from: 0, to: 4 },
  { name: '主歌', from: 4, to: 12 },
  { name: '预副歌', from: 12, to: 16 },
  { name: '副歌', from: 16, to: 24 },
  { name: '桥段', from: 24, to: 28 },
  { name: '尾声', from: 28, to: 32 },
]
const BASE_DENSITY: Record<string, number> = { 前奏: 0, 主歌: 1, 预副歌: 1, 副歌: 2, 桥段: 1, 尾声: 0 }

export function initSong(): Song {
  const bars = 32
  const tracks = {} as Record<TrackId, Cell[]>
  const mix = {} as Record<TrackId, Mix>
  TRACKS.forEach((t, ti) => {
    tracks[t.id] = Array.from({ length: bars }, (_, b) => {
      const si = SECTIONS.findIndex((s) => b >= s.from && b < s.to)
      const s = SECTIONS[si]!
      let density = BASE_DENSITY[s.name] ?? 0
      if (t.id === 'vocal' && (s.name === '前奏' || s.name === '尾声')) density = -1
      if (t.id === 'drums' && s.name === '前奏') density = -1
      return { seed: (ti + 1) * 1009 + si * 97 + (b % 2) * 13, density }
    })
    mix[t.id] = { vol: t.id === 'pad' ? 0.55 : 0.8, bright: 0 }
  })
  return { style: 'pop', bpm: 96, master: false, bars, sections: SECTIONS, tracks, mix }
}
