import { STYLES, TRACK_IDS } from './constants'
import type { OpDraft, Scope, Section, StyleId, TrackId } from './types'

export type Confidence = '高' | '中'

/** 澄清/提示卡上的一个选项:要么直接给出 Op,要么是一句要重新交给解析器的话 */
export interface IntentOption {
  label: string
  op?: OpDraft
  say?: string
}

export type Intent =
  | { kind: 'publish' }
  | { kind: 'op'; op: OpDraft; conf: Confidence }
  | { kind: 'clarify'; text: string; options: IntentOption[] }
  | { kind: 'nope'; text: string; options: IntentOption[] }

export interface IntentContext {
  sections: Section[]
  bars: number
  selection: Scope | null
}

const SECTION_WORDS: [string, string][] = [
  ['预副歌', '预副歌'], ['副歌', '副歌'], ['主歌', '主歌'], ['前奏', '前奏'],
  ['桥段', '桥段'], ['桥', '桥段'], ['尾声', '尾声'], ['结尾', '尾声'],
]

const TRACK_WORDS: [RegExp, TrackId][] = [
  [/鼓|节奏|drum/i, 'drums'],
  [/人声|唱|vocal|歌声/i, 'vocal'],
  [/贝斯|低音|bass/i, 'bass'],
  [/键盘|钢琴|和弦|keys|piano/i, 'keys'],
  [/铺底|pad|氛围|弦乐/i, 'pad'],
]

const restyleOp = (style: StyleId, bars: number): OpDraft => ({
  op: 'restyle',
  scope: { from: 0, to: bars, tracks: [...TRACK_IDS] },
  intent: { style },
})

/**
 * 意图层(规则版,LLM 的占位):自然语言 → 编辑指令。
 * 接真正的 LLM 后,只需要换掉这个函数,返回值的形状保持不变。
 */
export function parseIntent(text: string, ctx: IntentContext): Intent {
  const t = text
  const { sections, bars, selection: sel } = ctx
  const secName = SECTION_WORDS.find(([k]) => t.includes(k))?.[1]
  const S = secName ? sections.find((s) => s.name === secName) : undefined
  const trk = TRACK_WORDS.filter(([r]) => r.test(t)).map((x) => x[1])
  const scope = S ? { from: S.from, to: S.to } : sel ? { from: sel.from, to: sel.to } : null

  if (/发布|上线/.test(t)) return { kind: 'publish' }

  if (/整首|全部|整体|全曲|风格/.test(t) && /lo-?fi|低保真|摇滚|rock|流行|pop|风格|改成/i.test(t)) {
    const st: StyleId | null = /lo-?fi|低保真/i.test(t) ? 'lofi' : /摇滚|rock/i.test(t) ? 'rock' : /流行|pop/i.test(t) ? 'pop' : null
    if (!st) {
      return {
        kind: 'clarify',
        text: '想换成哪种风格？',
        options: (Object.entries(STYLES) as [StyleId, { name: string }][]).map(([k, v]) => ({ label: v.name, op: restyleOp(k, bars) })),
      }
    }
    return { kind: 'op', op: restyleOp(st, bars), conf: '高' }
  }

  if (/母带|响度/.test(t)) return { kind: 'op', op: { op: 'master' }, conf: '高' }

  if (/加.*桥|插入|延长|续写|转调|加一段/.test(t)) {
    return {
      kind: 'nope',
      text: '插入段落和转调要走 MIDI 路线，原型阶段还不支持（计划在 P2 接入）。最接近的做法是重写桥段伴奏：',
      options: [{ label: '重生成桥段键盘和贝斯', say: '桥段键盘和贝斯换个写法' }],
    }
  }

  const br = /亮|清晰|通透/.test(t) ? 1 : /暗|闷|柔和|温暖/.test(t) ? -1 : 0
  const vl = /大声|靠前|响一点|突出|大一点/.test(t) ? 1 : /小声|靠后|轻一点|小一点/.test(t) ? -1 : 0
  if (br || vl) {
    return {
      kind: 'op',
      op: {
        op: 'mix',
        scope: { from: 0, to: bars, tracks: trk.length ? trk : sel ? [...sel.tracks] : ['vocal'] },
        intent: br ? { bright: br } : { vol: vl },
      },
      conf: trk.length ? '高' : '中',
    }
  }

  const dd = /密|燃|丰富|激烈|热闹|多一点|炸/.test(t)
    ? 1
    : /稀|简单|安静|少一点|干净|收一点/.test(t)
      ? -1
      : /换|重新|不一样|再来|改|重写|变/.test(t)
        ? 0
        : null
  if (dd !== null) {
    const tr = trk.length ? trk : sel && !S ? [...sel.tracks] : TRACK_IDS.filter((x) => x !== 'vocal')
    if (!scope) {
      return {
        kind: 'clarify',
        text: '改哪一段？',
        options: sections.map((s) => ({
          label: s.name,
          op: { op: 'regenerate', scope: { from: s.from, to: s.to, tracks: tr }, intent: { density: dd } },
        })),
      }
    }
    return {
      kind: 'op',
      op: { op: 'regenerate', scope: { ...scope, tracks: tr }, intent: { density: dd } },
      conf: trk.length || (sel && !S) ? '高' : '中',
    }
  }

  if (/好听|高级|感觉|优化|提升|专业/.test(t)) {
    return {
      kind: 'clarify',
      text: '“更好听”有几种做法，你指的是？',
      options: [
        { label: '副歌更燃（鼓、贝斯更密）', say: '副歌鼓和贝斯更密' },
        { label: '人声更亮', say: '人声更亮' },
        { label: '一键母带', say: '做一下母带' },
      ],
    }
  }

  return {
    kind: 'nope',
    text: '这句我没能转成编辑指令。可以试试：',
    options: [
      { label: '副歌鼓再密一点', say: '副歌鼓再密一点' },
      { label: '人声更亮', say: '人声更亮' },
      { label: '整首改成 lo-fi', say: '整首改成 lo-fi' },
    ],
  }
}
