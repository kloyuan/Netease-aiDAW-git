import { TRACK_IDS } from './constants'
import type { Cell, Lyric, Mix, Section, Song, TrackId } from './types'

export const DEFAULT_SECTIONS: Section[] = [
  { name: '前奏', from: 0, to: 4 },
  { name: '主歌', from: 4, to: 12 },
  { name: '预副歌', from: 12, to: 16 },
  { name: '副歌', from: 16, to: 24 },
  { name: '桥段', from: 24, to: 28 },
  { name: '尾声', from: 28, to: 32 },
]

export const DEFAULT_LYRICS: Lyric[] = [
  { bar: 4, text: '路灯把影子拉得很长' },
  { bar: 8, text: '你说夏天不会结束' },
  { bar: 12, text: '晚风翻过旧日的街' },
  { bar: 16, text: '夏夜未眠 我们不说再见' },
  { bar: 20, text: '把星光装进口袋里面' },
  { bar: 24, text: '如果明天走得太远' },
]

const BASE_DENSITY: Record<string, number> = { 前奏: 0, 主歌: 1, 预副歌: 1, 副歌: 2, 桥段: 1, 尾声: 0 }

export const sectionIndexAt = (song: Pick<Song, 'sections'>, bar: number) =>
  song.sections.findIndex((s) => bar >= s.from && bar < s.to)

/** 示例工程《夏夜未眠》:流行 96 BPM,32 小节 */
export function createDemoSong(): Song {
  const bars = 32
  const sections = DEFAULT_SECTIONS.map((s) => ({ ...s }))
  const tracks = {} as Record<TrackId, Cell[]>
  const mix = {} as Record<TrackId, Mix>
  TRACK_IDS.forEach((id, ti) => {
    tracks[id] = Array.from({ length: bars }, (_, b) => {
      const si = sectionIndexAt({ sections }, b)
      const name = sections[si]!.name
      let density = BASE_DENSITY[name] ?? 0
      if (id === 'vocal' && (name === '前奏' || name === '尾声')) density = -1
      if (id === 'drums' && name === '前奏') density = -1
      return { seed: (ti + 1) * 1009 + si * 97 + (b % 2) * 13, density }
    })
    mix[id] = { vol: id === 'pad' ? 0.55 : 0.8, bright: 0 }
  })
  return { style: 'pop', bpm: 96, master: false, bars, sections, lyrics: DEFAULT_LYRICS.map((l) => ({ ...l })), tracks, mix }
}
