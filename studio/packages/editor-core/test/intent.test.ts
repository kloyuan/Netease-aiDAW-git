import { describe, expect, it } from 'vitest'
import { addMemory, createDemoSong, makeCandidateSeeds, memoryFrom, parseIntent } from '../src'
import type { Scope } from '../src'
import { protoParse } from './protoParse'

const song = createDemoSong()
const ctx = (selection: Scope | null) => ({ sections: song.sections, bars: song.bars, selection })

const SELECTIONS: (Scope | null)[] = [
  null,
  { from: 16, to: 24, tracks: ['drums', 'bass'] },
  { from: 4, to: 8, tracks: ['vocal'] },
]

const CORPUS = [
  // 示例芯片和文档里的说法
  '副歌鼓再密一点', '人声更亮', '整首改成 lo-fi', '更好听一点',
  // 区段 + 轨道 + 方向
  '主歌贝斯更简单', '预副歌键盘丰富一点', '桥段的鼓和主歌几乎一样', '前奏铺底换个写法', '尾声安静一点', '结尾收一点', '桥鼓炸一点',
  '副歌人声重写', '副歌不一样', '主歌再来一版',
  // 没有区段词,看选区
  '鼓更密', '鼓再简单一点', '换个写法', '重新来一遍', '热闹一点', '稀一点',
  // 混音
  '人声更清晰', '键盘更通透', '贝斯暗一点', '整体温暖一点', '人声大声一点', '鼓小声一点', '贝斯靠前', '铺底轻一点', '更亮', '突出一点',
  // 风格
  '整首改成摇滚', '全曲改成流行', '整体换成 rock', '整首改成 lofi', '整首改成低保真', '整首风格改一下', '改整体风格', '全部改成 pop',
  // 母带
  '做一下母带', '响度提升一点', '一键母带',
  // 发布
  '发布', '上线吧', '发布当前版本',
  // 不支持
  '加一段桥', '插入一个新段落', '延长副歌', '续写一段', '转调', '加一段间奏',
  // 模糊
  '更专业', '提升一下', '优化一下', '感觉不对', '更高级',
  // 完全无关
  '今天天气怎么样', 'hello', '', '   ', '唱得不错',
]

describe('意图解析与原型逐项等价', () => {
  for (const sel of SELECTIONS) {
    it(`选区 ${sel ? JSON.stringify(sel) : '无'}:${CORPUS.length} 句话结果一致`, () => {
      for (const text of CORPUS) {
        expect(parseIntent(text, ctx(sel)), `「${text}」`).toEqual(protoParse(text, sel))
      }
    })
  }
})

describe('意图解析的具体行为', () => {
  it('副歌鼓再密一点 → 重生成副歌鼓,更密', () => {
    expect(parseIntent('副歌鼓再密一点', ctx(null))).toEqual({
      kind: 'op',
      op: { op: 'regenerate', scope: { from: 16, to: 24, tracks: ['drums'] }, intent: { density: 1 } },
      conf: '高',
    })
  })

  it('没指定轨道时默认只改伴奏,置信度为中', () => {
    const r = parseIntent('副歌更燃', ctx(null))
    expect(r).toMatchObject({ kind: 'op', conf: '中', op: { scope: { tracks: ['drums', 'bass', 'keys', 'pad'] } } })
  })

  it('没有区段也没有选区时,追问改哪一段', () => {
    const r = parseIntent('鼓更密', ctx(null))
    expect(r.kind).toBe('clarify')
    if (r.kind === 'clarify') expect(r.options.map((o) => o.label)).toEqual(['前奏', '主歌', '预副歌', '副歌', '桥段', '尾声'])
  })

  it('人声更亮默认作用于人声,选区轨道优先于默认', () => {
    expect(parseIntent('更亮', ctx(null))).toMatchObject({ op: { scope: { tracks: ['vocal'] } }, conf: '中' })
    expect(parseIntent('更亮', ctx(SELECTIONS[1]!))).toMatchObject({ op: { scope: { tracks: ['drums', 'bass'] } } })
  })

  it('"预副歌"不会被"副歌"抢先匹配', () => {
    expect(parseIntent('预副歌鼓更密', ctx(null))).toMatchObject({ op: { scope: { from: 12, to: 16 } } })
  })
})

describe('记忆', () => {
  const reg = (density: number, tracks: ('drums' | 'bass')[]) =>
    ({ op: 'regenerate', scope: { from: 0, to: 4, tracks }, intent: { density }, source: 'chat', parent: 'v1' }) as const

  it('从被采用的修改里学偏好', () => {
    expect(memoryFrom(reg(1, ['drums']))).toBe('接受更密的鼓型')
    expect(memoryFrom(reg(1, ['bass']))).toBeNull()
    expect(memoryFrom(reg(-1, ['bass']))).toBe('偏好更简的编曲')
    expect(memoryFrom({ op: 'restyle', scope: { from: 0, to: 32, tracks: [] }, intent: { style: 'lofi' }, source: 'chat', parent: 'v1' })).toBe('试过 Lo-fi 风格')
    expect(memoryFrom({ op: 'mix', scope: { from: 0, to: 32, tracks: ['vocal'] }, intent: { bright: 1 }, source: 'chat', parent: 'v1' })).toBe('人声偏亮')
    expect(memoryFrom({ op: 'mix', scope: { from: 0, to: 32, tracks: ['drums'] }, intent: { bright: 1 }, source: 'chat', parent: 'v1' })).toBeNull()
    expect(memoryFrom({ op: 'master', source: 'chat', parent: 'v1' })).toBeNull()
  })

  it('不重复,最多 5 条,挤掉最早的', () => {
    expect(addMemory(['a'], 'a')).toEqual({ list: ['a'], added: false })
    let l = ['1', '2', '3', '4', '5']
    l = addMemory(l, '6').list
    expect(l).toEqual(['2', '3', '4', '5', '6'])
  })
})

describe('候选', () => {
  it('3 个种子,可注入随机源', () => {
    let i = 0
    expect(makeCandidateSeeds(() => [0.1, 0.2, 0.3][i++]!)).toEqual([100000, 200000, 300000])
  })
})
