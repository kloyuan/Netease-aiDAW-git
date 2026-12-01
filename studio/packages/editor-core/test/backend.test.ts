import { describe, expect, it } from 'vitest'
import { MockBackend, createDemoSong } from '../src'

const op = { op: 'regenerate', scope: { from: 0, to: 4, tracks: ['drums'] }, source: 'chat', parent: 'v1' } as const

describe('MockBackend', () => {
  const b = new MockBackend({ latencyScale: 0, rand: () => 0.5, qcFailRate: 0 })
  it('生成 3 个候选', async () => {
    const r = await b.generate({ op: op as never, base_version: 'v1', base: createDemoSong() })
    expect(r.candidates).toHaveLength(3)
    expect(r.candidates.map((c) => c.label)).toEqual(['A', 'B', 'C'])
    expect(r.qcFail).toBe(false)
  })
  it('可以被中止', async () => {
    const slow = new MockBackend()
    const ac = new AbortController()
    const p = slow.generate({ op: op as never, base_version: 'v1' }, { signal: ac.signal })
    ac.abort()
    await expect(p).rejects.toThrow()
  })
  it('解析走规则解析器', async () => {
    const r = await b.parse({ text: '发布', session_id: 's', context: { sections: [], bars: 32, selection: null } })
    expect(r.kind).toBe('publish')
  })
  it('进度回调递增到 1', async () => {
    const seen: number[] = []
    await b.generate({ op: op as never, base_version: 'v1' }, { onProgress: (p) => seen.push(p) })
    expect(seen[seen.length - 1]).toBe(1)
    expect([...seen].sort((a, b) => a - b)).toEqual(seen)
  })
  it('操作类解析带估价', async () => {
    const r = await b.parse({ text: '副歌的鼓更密一点', session_id: 's', context: { sections: [{ name: '副歌', from: 16, to: 24 }], bars: 32, selection: null } })
    expect(r.kind).toBe('op')
    expect(r.kind === 'op' && r.estimate?.credits).toBeGreaterThan(0)
  })
  it('发布返回 ok', async () => {
    expect((await b.publish('v1')).ok).toBe(true)
  })
})
