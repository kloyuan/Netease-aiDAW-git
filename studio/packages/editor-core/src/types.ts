// 数据模型。参考 specs/Design.md 第 3 节(Op)与原型 prototype/index.html。

export type TrackId = 'vocal' | 'drums' | 'bass' | 'keys' | 'pad'

export const TRACKS: ReadonlyArray<{ id: TrackId; name: string }> = [
  { id: 'vocal', name: '人声' },
  { id: 'drums', name: '鼓' },
  { id: 'bass', name: '贝斯' },
  { id: 'keys', name: '键盘' },
  { id: 'pad', name: '铺底' },
]

export type StyleId = 'pop' | 'lofi' | 'rock'

/** 一小节里某条轨道的内容:种子 + 密度(-1 表示该小节无内容) */
export interface Cell {
  seed: number
  density: number
}

export interface Mix {
  vol: number
  /** 高频增减,范围 -2..2 */
  bright: number
}

export interface Section {
  name: string
  /** 起始小节(含,从 0 起) */
  from: number
  /** 结束小节(不含) */
  to: number
}

export interface Lyric {
  /** 起始小节(从 0 起),每句占 4 小节 */
  bar: number
  text: string
}

/** 工程快照。版本树的每个节点保存一份不可变快照。 */
export interface Song {
  style: StyleId
  bpm: number
  master: boolean
  bars: number
  sections: Section[]
  lyrics: Lyric[]
  tracks: Record<TrackId, Cell[]>
  mix: Record<TrackId, Mix>
}

/** 小节范围 + 轨道,[from, to) */
export interface Scope {
  from: number
  to: number
  tracks: TrackId[]
}

export type OpSource = 'chat' | 'timeline' | 'panel' | 'agent' | 'button' | 'clarify' | 'section'

/** 统一编辑指令。目前覆盖原型已有的四种。 */
export type Op =
  | { op: 'regenerate'; scope: Scope; intent: { density?: number; hint?: string }; source: OpSource; parent: string }
  | { op: 'restyle'; scope: Scope; intent: { style: StyleId }; source: OpSource; parent: string }
  | { op: 'mix'; scope: Scope; intent: { vol?: number; bright?: number }; source: OpSource; parent: string }
  | { op: 'master'; source: OpSource; parent: string }

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never

/** 还没填来源和父版本的 Op:解析器和建议产出的是它,提交时由编排层补全。 */
export type OpDraft = DistributiveOmit<Op, 'source' | 'parent'>

export interface VersionNode {
  id: string
  parent: string | null
  label: string
  snapshot: Song
}

export type DrumPiece = 'k' | 's' | 'h'

/** 一个音符。st 为小节内 16 分音符步位(0..15);鼓的 p 是打击乐件,其余是 MIDI 音高 */
export interface Note {
  st: number
  len: number
  p: number | DrumPiece
  v: number
}
