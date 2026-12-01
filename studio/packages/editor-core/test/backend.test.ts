import { describe, expect, it } from 'vitest'
import { MockBackend, createDemoSong } from '../src'

const op = { op: 'regenerate', scope: { from: 0, to: 4, tracks: ['drums'] }, source: 'chat', parent: 'v1' } as const

describe('MockBackend', () => {
  const b = new MockBackend({ latencyScale: 0, rand: () => 0.5, qcFailRate: 0 })
  it('生成 3 个候选', async () => {
    const r = await b.generate({ op: op as never, base: createDemoSong() })
    expect(r.seeds).toHaveLength(3)
    expect(r.qcFail).toBe(false)
  })
  it('可以被中止', async () => {
    const slow = new MockBackend()
    const ac = new AbortController()
    const p = slow.generate({ op: op as never, base: createDemoSong() }, ac.signal)
    ac.abort()
    await expect(p).rejects.toThrow()
  })
  it('解析走规则解析器', async () => {
    const r = await b.parse('发布', { sections: [], bars: 32, selection: null })
    expect(r.kind).toBe('publish')
  })
  it('发布返回 ok', async () => {
    expect((await b.publish('v1')).ok).toBe(true)
  })
})
