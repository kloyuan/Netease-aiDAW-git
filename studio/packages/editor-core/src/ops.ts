import { LEVEL, ROUTE, STYLES, TRACK_IDS, TRACK_NAME } from './constants'
import { sectionIndexAt } from './song'
import type { Op, Scope, Song } from './types'
import { clamp, clone } from './util'

/** 一次生成的积分成本 */
export function cost(op: Op): number {
  if (op.op === 'regenerate') {
    return Math.max(1, Math.ceil((op.scope.tracks.length * (op.scope.to - op.scope.from)) / 8)) * 3
  }
  if (op.op === 'restyle') return 20
  return 0
}

/** "副歌 第 17–24 小节" 这样的位置描述 */
export function describeScope(song: Pick<Song, 'sections'>, s: Pick<Scope, 'from' | 'to'>): string {
  const sec = song.sections.find((x) => x.from === s.from && x.to === s.to)
  return (sec ? sec.name + ' ' : '') + `第 ${s.from + 1}–${s.to} 小节`
}

/** 执行前展示给用户的一句话说明 */
export function describeOp(song: Pick<Song, 'sections'>, op: Op): string {
  const tn = 'scope' in op ? op.scope.tracks.map((id) => TRACK_NAME[id]).join('、') : ''
  switch (op.op) {
    case 'regenerate': {
      const d = op.intent.density ?? 0
      return `重生成 ${describeScope(song, op.scope)} · ${tn}` + (d > 0 ? '（更密）' : d < 0 ? '（更简）' : '（换个写法）')
    }
    case 'restyle':
      return `整首改为 ${STYLES[op.intent.style].name} · ${STYLES[op.intent.style].bpm} BPM`
    case 'mix': {
      const { bright, vol } = op.intent
      return tn + (bright ? ` 高频 ${bright > 0 ? '+' : '−'}5 dB` : ` 音量 ${(vol ?? 0) > 0 ? '+' : '−'}3 dB`)
    }
    case 'master':
      return '一键母带：总线压缩 + 响度提升'
  }
}

export const routeOf = (op: Op) => ROUTE[op.op]!
export const levelOf = (op: Op) => LEVEL[op.op]!

/** 把一个候选(用种子表示)应用到基线工程上,得到新的工程。不修改 base。 */
export function applyCandidate(base: Song, op: Op, seed: number): Song {
  const s = clone(base)
  if (op.op === 'restyle') {
    s.style = op.intent.style
    s.bpm = STYLES[s.style].bpm
    TRACK_IDS.forEach((id, ti) =>
      s.tracks[id].forEach((c, b) => {
        c.seed = seed + ti * 1009 + sectionIndexAt(s, b) * 97 + (b % 2) * 13
      }),
    )
    return s
  }
  if (op.op === 'regenerate') {
    const dd = op.intent.density ?? 0
    op.scope.tracks.forEach((id, ti) => {
      for (let b = op.scope.from; b < op.scope.to; b++) {
        const c = s.tracks[id][b]!
        if (c.density < 0 && id === 'vocal') continue
        const density = dd > 0 ? clamp(c.density + 1, 0, 3) : dd < 0 ? (c.density < 0 ? -1 : clamp(c.density - 1, 0, 3)) : c.density
        s.tracks[id][b] = { seed: seed + ti * 1009 + (b % 2) * 13, density }
      }
    })
  }
  return s
}

/** 确定性 DSP 操作(混音、母带)。不调用生成模型,不修改 base。 */
export function applyDsp(base: Song, op: Op): Song {
  const s = clone(base)
  if (op.op === 'master') {
    s.master = true
  } else if (op.op === 'mix') {
    op.scope.tracks.forEach((id) => {
      const m = s.mix[id]
      if (op.intent.bright) m.bright = clamp(m.bright + op.intent.bright, -2, 2)
      else m.vol = clamp(+(m.vol + (op.intent.vol ?? 0) * 0.15).toFixed(2), 0.05, 1)
    })
  }
  return s
}

/** 发给后端的编辑指令 JSON(见 Design.md 3.1) */
export function toJSON(op: Op, client: 'app' | 'desktop') {
  const o: Record<string, unknown> = { op: op.op }
  if ('scope' in op) o.scope = { bars: [op.scope.from + 1, op.scope.to], tracks: op.scope.tracks }
  if ('intent' in op) o.intent = op.intent
  if (op.op === 'regenerate') o.keep = ['tempo', 'key', 'outside_selection']
  if (op.op === 'restyle') o.keep = ['lyrics', 'structure']
  if (op.op === 'regenerate' || op.op === 'restyle') o.candidates = 3
  o.source = op.source
  o.client = client
  o.parent_version = op.parent
  return o
}
