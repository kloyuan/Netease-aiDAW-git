import type { StyleId, TrackId } from './types'

export const TRACK_IDS: TrackId[] = ['vocal', 'drums', 'bass', 'keys', 'pad']

export const TRACK_NAME: Record<TrackId, string> = {
  vocal: '人声',
  drums: '鼓',
  bass: '贝斯',
  keys: '键盘',
  pad: '铺底',
}

export const STYLES: Record<StyleId, { name: string; bpm: number }> = {
  pop: { name: '流行', bpm: 96 },
  lofi: { name: 'Lo-fi', bpm: 82 },
  rock: { name: '摇滚', bpm: 112 },
}

/** 四小节循环的和弦(MIDI 音高):Am F C G */
export const CHORDS: number[][] = [
  [57, 60, 64],
  [53, 57, 60],
  [48, 52, 55],
  [55, 59, 62],
]

/** A 小调五声音阶,用于旋律 */
export const PENTATONIC = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79]

/** 每小节 16 个步位 */
export const STEPS_PER_BAR = 16

export const ROUTE: Record<string, { label: string; kind: 'gen' | 'full' | 'dsp' }> = {
  regenerate: { label: '局部生成', kind: 'gen' },
  restyle: { label: '整曲生成', kind: 'full' },
  mix: { label: 'DSP 快路径', kind: 'dsp' },
  master: { label: 'DSP 快路径', kind: 'dsp' },
}

/** 确认等级(见 Design.md) */
export const LEVEL: Record<string, string> = {
  regenerate: 'L1 一键确认',
  restyle: 'L2 强确认',
  mix: 'L0 自动执行',
  master: 'L0 自动执行',
}
