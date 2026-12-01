import { describe, expect, it } from 'vitest'
import { applyCandidate, applyDsp, checkout, commit, createDemoSong, createTree, describeOp, toJSON } from '../src'
import type { Op } from '../src'

const regen = (density: number): Extract<Op, { op: 'regenerate' }> => ({
  op: 'regenerate',
  scope: { from: 24, to: 28, tracks: ['drums'] },
  intent: { density },
  source: 'agent',
  parent: 'v1',
})

describe('applyCandidate', () => {
  it('不修改基线,只改选区内的目标轨', () => {
    const base = createDemoSong()
    const before = JSON.stringify(base)
    const next = applyCandidate(base, regen(1), 777)
    expect(JSON.stringify(base)).toBe(before)
    expect(next.tracks.drums[24]!.density).toBe(base.tracks.drums[24]!.density + 1)
    expect(next.tracks.drums[24]!.seed).not.toBe(base.tracks.drums[24]!.seed)
    expect(next.tracks.drums[23]).toEqual(base.tracks.drums[23])
    expect(next.tracks.drums[28]).toEqual(base.tracks.drums[28])
    expect(next.tracks.bass).toEqual(base.tracks.bass)
  })

  it('密度夹在 0..3,空小节(-1)变简后仍为 -1', () => {
    const base = createDemoSong()
    const up = applyCandidate(base, { ...regen(1), scope: { from: 16, to: 24, tracks: ['drums'] } }, 1)
    expect(up.tracks.drums[16]!.density).toBe(3)
    const intro = applyCandidate(base, { ...regen(-1), scope: { from: 0, to: 4, tracks: ['drums'] } }, 1)
    expect(intro.tracks.drums[0]!.density).toBe(-1)
  })

  it('不会给没有人声的前奏凭空生成人声', () => {
    const base = createDemoSong()
    const next = applyCandidate(base, { ...regen(1), scope: { from: 0, to: 4, tracks: ['vocal'] } }, 1)
    expect(next.tracks.vocal.slice(0, 4).every((c) => c.density === -1)).toBe(true)
  })

  it('restyle 改风格和 BPM,所有轨换种子', () => {
    const base = createDemoSong()
    const next = applyCandidate(base, { op: 'restyle', scope: { from: 0, to: 32, tracks: ['vocal'] }, intent: { style: 'lofi' }, source: 'chat', parent: 'v1' }, 5)
    expect(next.style).toBe('lofi')
    expect(next.bpm).toBe(82)
    expect(next.tracks.keys[0]!.seed).not.toBe(base.tracks.keys[0]!.seed)
  })
})

describe('applyDsp', () => {
  it('mix 的高频和音量按步长变化并夹紧', () => {
    const base = createDemoSong()
    const mix = (intent: { vol?: number; bright?: number }): Op => ({ op: 'mix', scope: { from: 0, to: 32, tracks: ['vocal'] }, intent, source: 'chat', parent: 'v1' })
    expect(applyDsp(base, mix({ bright: 1 })).mix.vocal.bright).toBe(1)
    expect(applyDsp(applyDsp(applyDsp(base, mix({ bright: 1 })), mix({ bright: 1 })), mix({ bright: 1 })).mix.vocal.bright).toBe(2)
    expect(applyDsp(base, mix({ vol: 1 })).mix.vocal.vol).toBe(0.95)
    expect(applyDsp(base, mix({ vol: -1 })).mix.vocal.vol).toBe(0.65)
    expect(base.mix.vocal.bright).toBe(0)
  })

  it('master 置标志', () => {
    const base = createDemoSong()
    expect(applyDsp(base, { op: 'master', source: 'chat', parent: 'v1' }).master).toBe(true)
    expect(base.master).toBe(false)
  })
})

describe('describeOp / toJSON', () => {
  it('说明文字', () => {
    const song = createDemoSong()
    expect(describeOp(song, { ...regen(1), scope: { from: 16, to: 24, tracks: ['drums'] } })).toBe('重生成 副歌 第 17–24 小节 · 鼓（更密）')
    expect(describeOp(song, regen(-1))).toBe('重生成 桥段 第 25–28 小节 · 鼓（更简）')
    expect(describeOp(song, { op: 'master', source: 'chat', parent: 'v1' })).toBe('一键母带：总线压缩 + 响度提升')
  })

  it('指令 JSON 小节从 1 起、闭区间', () => {
    const j = toJSON(regen(1), 'desktop') as Record<string, unknown>
    expect(j.scope).toEqual({ bars: [25, 28], tracks: ['drums'] })
    expect(j.candidates).toBe(3)
    expect(j.client).toBe('desktop')
    expect(j.parent_version).toBe('v1')
    expect(j.keep).toEqual(['tempo', 'key', 'outside_selection'])
  })
})

describe('版本树', () => {
  it('提交、回退、再提交会分叉', () => {
    const s1 = createDemoSong()
    let t = createTree(s1)
    const s2 = applyCandidate(s1, regen(1), 1)
    t = commit(t, s2, '鼓更密')
    const s3 = applyDsp(s2, { op: 'master', source: 'chat', parent: 'v2' })
    t = commit(t, s3, '母带')
    expect(t.nodes.map((n) => [n.id, n.parent])).toEqual([['v1', null], ['v2', 'v1'], ['v3', 'v2']])

    const back = checkout(t, 'v1')!
    expect(back.song).toEqual(s1)
    const s4 = applyCandidate(back.song, regen(-1), 2)
    const t2 = commit(back.tree, s4, '鼓更简')
    expect(t2.nodes[t2.nodes.length - 1]).toMatchObject({ id: 'v4', parent: 'v1' })
  })

  it('快照不受后续修改影响', () => {
    const s = createDemoSong()
    const t = createTree(s)
    s.bpm = 200
    expect(t.nodes[0]!.snapshot.bpm).toBe(96)
  })

  it('回退到不存在的版本返回 null', () => {
    expect(checkout(createTree(createDemoSong()), 'v9')).toBeNull()
  })
})
