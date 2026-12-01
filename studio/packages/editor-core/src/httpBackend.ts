import {
  MockBackend,
  type Backend,
  type Candidate,
  type Estimate,
  type GenerateOptions,
  type GenerateRequest,
  type GenerateResult,
  type ParseRequest,
  type ParseResult,
  type PublishResult,
} from './backend'
import { TRACK_IDS } from './constants'
import type { IntentOption } from './intent'
import { toJSON } from './ops'
import type { Op, OpDraft, Scope, TrackId } from './types'

/**
 * 真实后端实现,线上字段以 specs/backend-api-v1-mvp.md 为准(全部 snake_case)。
 * 小节编号:线上 1 起闭区间,内部 0 起,转换都在这个文件里。
 */

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public retryAfter?: number,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export interface HttpBackendOptions {
  /** 不含 /v1,例如 https://api.example.com */
  baseUrl: string
  /** 原生壳经 JS Bridge 注入的短期 token */
  getToken?: () => string | null | Promise<string | null>
  /** 收到 401 时向原生壳要新 token;没有则不重试 */
  refreshToken?: () => string | null | Promise<string | null>
  client?: 'app' | 'desktop'
  fetch?: typeof fetch
  uuid?: () => string
  /** SSE 多久没有任何事件就降级为轮询。契约:30 秒 */
  sseIdleMs?: number
  /** 轮询间隔。契约:2 秒 */
  pollMs?: number
}

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const abortError = () => new DOMException('aborted', 'AbortError')
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(abortError())
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(t)
      reject(abortError())
    })
  })

const wireScope = (s: Scope) => ({ bars: [s.from + 1, s.to], tracks: s.tracks })

export function opToWire(op: Op, client: 'app' | 'desktop'): Json {
  if (op.op === 'mix' || op.op === 'master') throw new Error(`${op.op} 在前端本地处理,不能发给后端`)
  return toJSON(op, client)
}

/** 线上 Op → 前端 OpDraft。restyle 可能省略 scope,按整首补齐 */
export function opFromWire(w: Json, totalBars: number): OpDraft {
  const bars: [number, number] = w.scope?.bars ?? [1, totalBars]
  const scope: Scope = {
    from: bars[0] - 1,
    to: bars[1],
    tracks: (w.scope?.tracks ?? [...TRACK_IDS]) as TrackId[],
  }
  if (w.op === 'regenerate') {
    const intent: { density?: number; hint?: string } = {}
    if (w.intent?.density !== undefined) intent.density = w.intent.density
    if (w.intent?.hint !== undefined) intent.hint = w.intent.hint
    return { op: 'regenerate', scope, intent }
  }
  if (w.op === 'restyle') return { op: 'restyle', scope, intent: { style: w.intent.style } }
  throw new ApiError(502, 'bad_response', `后端返回了不认识的操作:${String(w.op)}`)
}

export class HttpBackend implements Backend {
  private f: typeof fetch
  private client: 'app' | 'desktop'
  constructor(private o: HttpBackendOptions) {
    this.f = o.fetch ?? ((...a) => fetch(...a))
    this.client = o.client ?? 'desktop'
  }
  private uuid = () => this.o.uuid?.() ?? crypto.randomUUID()
  private url = (p: string) => `${this.o.baseUrl.replace(/\/$/, '')}/v1${p}`

  /** 带鉴权的请求:401 向原生壳换新 token 重试一次;429 按 Retry-After 等一次 */
  private async request(path: string, init: RequestInit = {}, extra: Record<string, string> = {}): Promise<Response> {
    let refreshed = false
    let waited = false
    for (;;) {
      const token = await this.o.getToken?.()
      const headers: Record<string, string> = { ...extra }
      if (init.body) headers['Content-Type'] = 'application/json'
      if (token) headers.Authorization = `Bearer ${token}`
      const r = await this.f(this.url(path), { ...init, headers })
      if (r.ok) return r
      const err = await toApiError(r)
      if (r.status === 401 && this.o.refreshToken && !refreshed) {
        refreshed = true
        const t = await this.o.refreshToken()
        if (t) {
          this.o.getToken = () => t
          continue
        }
      }
      if (r.status === 429 && !waited && (err.retryAfter ?? 99) <= 10) {
        waited = true
        await sleep((err.retryAfter ?? 1) * 1000, init.signal ?? undefined)
        continue
      }
      throw err
    }
  }

  async parse(req: ParseRequest, signal?: AbortSignal): Promise<ParseResult> {
    const c = req.context
    const body = {
      text: req.text,
      session_id: req.session_id,
      context: {
        sections: c.sections.map((s) => ({ name: s.name, bars: [s.from + 1, s.to] })),
        bars: c.bars,
        selection: c.selection ? wireScope(c.selection) : null,
        bpm: c.bpm,
        key: c.key,
        lyrics: c.lyrics?.map((l) => ({ bar: l.bar + 1, text: l.text })),
        recent_ops: (c.recent_ops ?? []).filter((o) => o.op === 'regenerate' || o.op === 'restyle').map((o) => opToWire(o, this.client)),
      },
    }
    const r = await this.request('/intent/parse', { method: 'POST', body: JSON.stringify(body), signal })
    const d: Json = await r.json()
    const options = (list: Json[] | undefined): IntentOption[] =>
      (list ?? []).map((o) => ({
        label: o.label,
        ...(o.op ? { op: opFromWire(o.op, c.bars) } : {}),
        ...(o.say ? { say: o.say } : {}),
      }))
    switch (d.kind) {
      case 'op':
        return {
          kind: 'op',
          op: opFromWire(d.op, c.bars),
          conf: d.confidence === '中' ? '中' : '高',
          ...(d.estimate ? { estimate: d.estimate as Estimate } : {}),
        }
      case 'clarify':
      case 'nope':
        return { kind: d.kind, text: String(d.text ?? ''), options: options(d.options) }
      case 'publish':
        return { kind: 'publish' }
      default:
        throw new ApiError(502, 'bad_response', '后端返回了不认识的解析结果')
    }
  }

  async generate(req: GenerateRequest, opts: GenerateOptions = {}): Promise<GenerateResult> {
    const { signal, onProgress } = opts
    if (signal?.aborted) throw abortError()
    const key = req.idempotencyKey ?? this.uuid()
    let jobId: string | null = null
    let aborted = false
    // 拿到 job_id 之前 abort:等创建返回后补发 DELETE(契约 §5)
    const onAbort = () => {
      aborted = true
      if (jobId) void this.cancel(jobId)
    }
    signal?.addEventListener('abort', onAbort)
    try {
      // 创建请求不带 signal:否则无法知道服务端是否已建了任务
      const body = { op: opToWire(req.op, this.client), base_version: req.base_version }
      const r = await this.request('/jobs', { method: 'POST', body: JSON.stringify(body) }, { 'Idempotency-Key': key })
      const created: Json = await r.json()
      jobId = created.job_id as string
      if (aborted) {
        await this.cancel(jobId)
        throw abortError()
      }
      const watch = new AbortController()
      const stop = () => watch.abort()
      signal?.addEventListener('abort', stop)
      try {
        const final = await this.watchSse(jobId, watch.signal, onProgress).catch((e: unknown) => {
          if (aborted) throw e
          return null // 事件通道不可用(连接失败/404/无事件超时):降级轮询,任务本身的失败由 finish 抛出
        })
        const done = final ?? (await this.poll(jobId, signal, onProgress))
        if (aborted) throw abortError()
        return finish(done)
      } finally {
        signal?.removeEventListener('abort', stop)
      }
    } finally {
      signal?.removeEventListener('abort', onAbort)
    }
  }

  /** 读 SSE 直到终态。连接失败、无事件超时都会抛出非 ApiError,由调用方降级 */
  private async watchSse(jobId: string, signal: AbortSignal, onProgress?: (p: number) => void): Promise<Json> {
    const idle = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const bump = () => {
      clearTimeout(timer)
      timer = setTimeout(() => idle.abort(), this.o.sseIdleMs ?? 30000)
    }
    const any = (a: AbortSignal, b: AbortSignal) => {
      const c = new AbortController()
      for (const s of [a, b]) s.aborted ? c.abort() : s.addEventListener('abort', () => c.abort())
      return c.signal
    }
    bump()
    try {
      const r = await this.request(`/jobs/${jobId}/events`, { signal: any(signal, idle.signal) }, { Accept: 'text/event-stream' })
      if (!r.body) throw new Error('no body')
      const reader = r.body.getReader()
      const dec = new TextDecoder()
      let buf = ''
      for (;;) {
        const { value, done } = await reader.read()
        if (done) throw new Error('sse closed before terminal event')
        bump()
        buf += dec.decode(value, { stream: true })
        let i: number
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i)
          buf = buf.slice(i + 2)
          let ev = 'message'
          let data = ''
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) ev = line.slice(6).trim()
            else if (line.startsWith('data:')) data += line.slice(5).trim()
          }
          if (!data) continue
          const d: Json = JSON.parse(data)
          if (ev === 'progress') onProgress?.(Number(d.progress))
          else if (ev === 'done') return { ...d, status: 'succeeded' }
          else if (ev === 'failed') return { ...d, status: 'failed' }
          else if (ev === 'canceled') return { ...d, status: 'canceled' }
        }
      }
    } finally {
      clearTimeout(timer)
    }
  }

  private async poll(jobId: string, signal?: AbortSignal, onProgress?: (p: number) => void): Promise<Json> {
    for (;;) {
      const r = await this.request(`/jobs/${jobId}`, { signal })
      const d: Json = await r.json()
      if (d.status === 'succeeded' || d.status === 'failed' || d.status === 'canceled') return d
      if (typeof d.progress === 'number') onProgress?.(d.progress)
      await sleep(this.o.pollMs ?? 2000, signal)
    }
  }

  /** 取消任务。已终态(409)或网络错误都忽略,不影响结果 */
  async cancel(jobId: string): Promise<void> {
    try {
      await this.request(`/jobs/${jobId}`, { method: 'DELETE' })
    } catch {
      /* 取消是尽力而为 */
    }
  }

  /** MVP:发布不在契约内,先用演示实现 */
  publish(version: string, signal?: AbortSignal): Promise<PublishResult> {
    return new MockBackend().publish(version, signal)
  }
}

function finish(d: Json): GenerateResult {
  if (d.status === 'canceled') throw abortError()
  if (d.status === 'failed') throw new ApiError(200, d.code ?? 'generation_failed', d.message ?? '生成失败')
  return {
    jobId: d.job_id,
    candidates: (d.candidates ?? []) as Candidate[],
    qcFail: !!d.qc_fail,
    ...(d.charged !== undefined ? { charged: d.charged } : {}),
    ...(d.balance !== undefined ? { balance: d.balance } : {}),
  }
}

async function toApiError(r: Response): Promise<ApiError> {
  let code = 'internal'
  let message = '服务暂时不可用,请稍后重试'
  try {
    const d: Json = await r.json()
    if (d.code) code = d.code
    if (d.message) message = d.message
  } catch {
    /* 响应体不是 JSON */
  }
  const ra = Number(r.headers.get('Retry-After'))
  return new ApiError(r.status, code, message, Number.isFinite(ra) && ra > 0 ? ra : undefined)
}
