import { afterEach, describe, expect, it } from 'vitest'
import { ApiError, HttpBackend, createDemoSong, type Op, type ParseRequest } from '../src'
import { createFakeApi, type FakeApiOptions } from '../../../tools/fake-api.mjs'

type Api = Awaited<ReturnType<typeof createFakeApi>>
let api: Api | undefined
const start = async (o: FakeApiOptions = {}, h: Partial<ConstructorParameters<typeof HttpBackend>[0]> = {}) => {
  api = await createFakeApi({ jobMs: 200, ...o })
  return new HttpBackend({ baseUrl: api.url, pollMs: 30, ...h })
}
afterEach(async () => {
  await api?.close()
  api = undefined
})

const chorus = { from: 16, to: 24, tracks: ['drums' as const] }
const regen = (hint?: string): Op => ({
  op: 'regenerate',
  scope: chorus,
  intent: { density: 1, ...(hint ? { hint } : {}) },
  source: 'chat',
  parent: 'v4',
})
const genReq = (op: Op = regen()) => ({ op, base_version: 'v4', base: createDemoSong() })
const parseReq = (text: string, selection = chorus as ParseRequest['context']['selection']): ParseRequest => ({
  text,
  session_id: 's1',
  context: { sections: [{ name: '副歌', from: 16, to: 24 }], bars: 32, selection, bpm: 96, key: 'A minor', lyrics: [{ bar: 16, text: '夏夜未眠' }] },
})

describe('HttpBackend.parse', () => {
  it('小节号按 1 起闭区间收发,附带估价', async () => {
    const b = await start()
    const r = await b.parse(parseReq('副歌的鼓更密一点'))
    expect(r.kind).toBe('op')
    if (r.kind !== 'op') return
    expect(r.op).toEqual({ op: 'regenerate', scope: { from: 16, to: 24, tracks: ['drums'] }, intent: { density: 1 } })
    expect(r.conf).toBe('高')
    expect(r.estimate).toEqual({ credits: 3, eta_s: 20 })
    const sent = api!.requests.find((q) => q.path === '/v1/intent/parse')!.body
    expect(sent.session_id).toBe('s1')
    expect(sent.context.selection.bars).toEqual([17, 24])
    expect(sent.context.sections[0].bars).toEqual([17, 24])
    expect(sent.context.lyrics[0].bar).toBe(17)
  })
  it('没选区时返回追问,选项里的 op 也会转换', async () => {
    const b = await start()
    const r = await b.parse(parseReq('鼓更密', null))
    expect(r.kind).toBe('clarify')
    if (r.kind !== 'clarify') return
    expect(r.options[0]!.op).toMatchObject({ op: 'regenerate', scope: { from: 16, to: 24 } })
    expect(r.options[1]!.say).toBe('鼓更密')
  })
  it('restyle 省略 scope 时按整首补齐', async () => {
    const b = await start()
    const r = await b.parse(parseReq('改成 Lo-fi'))
    expect(r.kind === 'op' && r.op).toMatchObject({ op: 'restyle', scope: { from: 0, to: 32 }, intent: { style: 'lofi' } })
  })
  it('nope 与 publish', async () => {
    const b = await start()
    expect((await b.parse(parseReq('我不会'))).kind).toBe('nope')
    expect((await b.parse(parseReq('发布'))).kind).toBe('publish')
  })
})

describe('HttpBackend.generate', () => {
  it('SSE:进度单调递增,结果带分轨音频与时间信息', async () => {
    const b = await start()
    const seen: number[] = []
    const r = await b.generate(genReq(), { onProgress: (p) => seen.push(p) })
    expect(r.jobId).toMatch(/^j_/)
    expect(r.candidates).toHaveLength(3)
    expect(r.qcFail).toBe(false)
    const c = r.candidates[0]!
    expect(c.preview_url).toMatch(/^http/)
    expect(c.stems?.map((s) => s.track)).toEqual(['drums'])
    expect(c.timing!.bars_start_offset_ms).toBeGreaterThan(0)
    expect(seen.length).toBeGreaterThan(0)
    expect([...seen].sort((a, b) => a - b)).toEqual(seen)
    const post = api!.requests.find((q) => q.method === 'POST' && q.path === '/v1/jobs')!
    expect(post.body.op).toMatchObject({ op: 'regenerate', scope: { bars: [17, 24], tracks: ['drums'] }, parent_version: 'v4', source: 'chat' })
    expect(post.body.base).toBeUndefined()
    expect(post.body.base_version).toBe('v4')
    expect(post.headers['idempotency-key']).toBeTruthy()
    expect(api!.requests.some((q) => q.path.endsWith('/events'))).toBe(true)
  })
  it('SSE 不可用时降级为轮询,结果一样', async () => {
    const b = await start({ sse: 'off' })
    const r = await b.generate(genReq())
    expect(r.candidates).toHaveLength(3)
    expect(api!.requests.filter((q) => q.method === 'GET' && /\/jobs\/j_\d+$/.test(q.path)).length).toBeGreaterThan(0)
  })
  it('SSE 连上但长时间没有事件时降级为轮询', async () => {
    const b = await start({ sse: 'silent' }, { sseIdleMs: 80 })
    const r = await b.generate(genReq())
    expect(r.candidates).toHaveLength(3)
  })
  it('任务失败:抛出带 code 和中文 message 的 ApiError', async () => {
    const b = await start()
    const e = await b.generate(genReq(regen('fail'))).catch((x) => x)
    expect(e).toBeInstanceOf(ApiError)
    expect(e).toMatchObject({ code: 'generation_failed', message: '生成失败，请重试' })
  })
  it('轮询路径上的失败同样抛出 ApiError', async () => {
    const b = await start({ sse: 'off' })
    const e = await b.generate(genReq(regen('fail'))).catch((x) => x)
    expect(e).toMatchObject({ code: 'generation_failed' })
  })
  it('中途取消:发 DELETE,调用方得到 AbortError', async () => {
    const b = await start()
    const ac = new AbortController()
    const p = b.generate(genReq(regen('slow')), { signal: ac.signal, onProgress: () => ac.abort() })
    const e = await p.catch((x) => x)
    expect(e.name).toBe('AbortError')
    await new Promise((r) => setTimeout(r, 100))
    expect(api!.requests.some((q) => q.method === 'DELETE')).toBe(true)
  })
  it('拿到 job_id 之前取消:创建返回后补发 DELETE', async () => {
    const b = await start()
    const ac = new AbortController()
    const p = b.generate(genReq(regen('slow')), { signal: ac.signal })
    ac.abort()
    expect((await p.catch((x) => x)).name).toBe('AbortError')
    await new Promise((r) => setTimeout(r, 100))
    expect(api!.requests.filter((q) => q.method === 'DELETE')).toHaveLength(1)
  })
  it('已经 abort 的信号:不发任何请求', async () => {
    const b = await start()
    const ac = new AbortController()
    ac.abort()
    expect((await b.generate(genReq(), { signal: ac.signal }).catch((x) => x)).name).toBe('AbortError')
    expect(api!.requests).toHaveLength(0)
  })
  it('同一个 Idempotency-Key 重复提交得到同一个任务', async () => {
    const b = await start()
    const a = await b.generate({ ...genReq(), idempotencyKey: 'k1' })
    const c = await b.generate({ ...genReq(), idempotencyKey: 'k1' })
    expect(c.jobId).toBe(a.jobId)
    expect(api!.requests.filter((q) => q.method === 'POST' && q.path === '/v1/jobs').every((q) => q.headers['idempotency-key'] === 'k1')).toBe(true)
  })
  it('后端 400:展示后端给的 message', async () => {
    const b = await start()
    const op = { ...regen(), scope: { from: 30, to: 40, tracks: ['drums' as const] } } as Op
    const e = await b.generate(genReq(op)).catch((x) => x)
    expect(e).toMatchObject({ status: 400, code: 'invalid_op', message: '小节范围超出歌曲长度' })
  })
  it('mix/master 不允许发给后端', async () => {
    const b = await start()
    const op: Op = { op: 'master', source: 'chat', parent: 'v1' }
    await expect(b.generate(genReq(op))).rejects.toThrow(/本地处理/)
  })
  it('429:按 Retry-After 等一次再重试', async () => {
    const b = await start({ rateLimitOnce: true })
    const t0 = Date.now()
    const r = await b.generate(genReq())
    expect(r.candidates).toHaveLength(3)
    expect(Date.now() - t0).toBeGreaterThanOrEqual(900)
  })
})

describe('HttpBackend 鉴权', () => {
  it('带 Bearer token', async () => {
    const b = await start({ token: 't1' }, { getToken: () => 't1' })
    await b.parse(parseReq('副歌的鼓更密一点'))
    expect(api!.requests[0]!.headers.authorization).toBe('Bearer t1')
  })
  it('401 时向原生壳要新 token,重试一次', async () => {
    let refreshed = 0
    const b = await start({ token: 'new' }, { getToken: () => 'old', refreshToken: () => (refreshed++, 'new') })
    const r = await b.parse(parseReq('副歌的鼓更密一点'))
    expect(r.kind).toBe('op')
    expect(refreshed).toBe(1)
  })
  it('刷新后仍然 401:抛出 unauthorized,不死循环', async () => {
    const b = await start({ token: 'x' }, { getToken: () => 'old', refreshToken: () => 'still-bad' })
    const e = await b.parse(parseReq('副歌的鼓更密一点')).catch((x) => x)
    expect(e).toMatchObject({ status: 401, code: 'unauthorized' })
  })
})
