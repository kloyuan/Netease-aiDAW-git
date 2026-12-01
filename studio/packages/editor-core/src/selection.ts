import { TRACK_IDS } from './constants'
import type { Lyric, Scope, Section, TrackId } from './types'
import { clamp } from './util'

/** 把任意位置夹成合法小节号 */
export const clampBar = (bar: number, bars: number) => clamp(Math.floor(bar), 0, bars - 1)

/** 横坐标比例(0..1)换成小节号 */
export const barFromRatio = (ratio: number, bars: number) => clampBar(ratio * bars, bars)

/**
 * 拖拽框选:起点和当前点分别是 (小节, 轨道序号),得到覆盖两点的矩形。
 * 小节范围是 [from, to),两个点所在的小节都包含在内。
 */
export function dragSelection(
  anchor: { bar: number; track: number },
  current: { bar: number; track: number },
): Scope {
  const t0 = Math.min(anchor.track, current.track)
  const t1 = Math.max(anchor.track, current.track)
  return {
    from: Math.min(anchor.bar, current.bar),
    to: Math.max(anchor.bar, current.bar) + 1,
    tracks: TRACK_IDS.slice(t0, t1 + 1),
  }
}

/** 点段落:选中该段所有轨道 */
export const sectionSelection = (s: Section): Scope => ({ from: s.from, to: s.to, tracks: [...TRACK_IDS] })

/** 点歌词:选中这句(4 小节)的人声轨 */
export const lyricSelection = (l: Lyric): Scope => ({ from: l.bar, to: l.bar + 4, tracks: ['vocal'] })

export const sameScope = (a: Scope | null, b: Scope | null) =>
  !!a && !!b && a.from === b.from && a.to === b.to && a.tracks.join() === b.tracks.join()

/** 某条轨道是否在选区里 */
export const inSelection = (sel: Scope | null, id: TrackId) => !!sel && sel.tracks.includes(id)
