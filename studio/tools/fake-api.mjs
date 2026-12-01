// 按 specs/backend-api-v1-mvp.md 实现的假后端:只用于前端联调和测试,返回固定数据。
// 单独启动:node tools/fake-api.mjs [端口]   (默认 8787)
import http from 'node:http'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const LEAD = 2

/** 生成一段简单的 WAV:每拍一声"哒",每小节第一拍更低更重,不同候选音高不同 */
function wav(ms, bpm, tone) {
  const sr = 22050
  const n = Math.floor((sr * ms) / 1000)
  const beat = Math.floor((sr * 60) / bpm)
  const buf = Buffer.alloc(44 + n * 2)
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8)
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34)
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) {
    const t = i % beat
    const strong = Math.floor(i / beat) % 4 === 0
    const f = (strong ? 220 : 440) * tone
    const env = Math.exp(-t / (sr * 0.06))
    buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * f * t) / sr) * env * 12000), 44 + i * 2)
  }
  return buf
}

/**
 * opts:
 *  token      设置后,请求头里的 Bearer 必须相等,否则 401
 *  jobMs      任务耗时,默认 400
 *  sse        'normal' | 'off'(events 返回 404) | 'silent'(连上但不发事件)
 *  rateLimitOnce  第一次创建任务返回 429 + Retry-After: 1
 */
export async function createFakeApi(opts = {}) {
  const jobMs = opts.jobMs ?? 400
  const sseMode = opts.sse ?? 'normal'
  const requests = []
  const jobs = new Map()
  const byKey = new Map()
  let limited = !!opts.rateLimitOnce
  let n = 0

  const send = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', ...headers })
    res.end(JSON.stringify(body))
  }
  const err = (res, status, code, message, headers) => send(res, status, { code, message }, headers)

  const state = (job) => {
    if (job.canceled) return { status: 'canceled', progress: job.progress }
    const p = Math.min(1, (Date.now() - job.t0) / job.ms)
    const progress = Math.floor(p * 4) / 4
    if (p >= 1) return job.fail ? { status: 'failed', progress: 1 } : { status: 'succeeded', progress: 1 }
    return { status: p < 0.1 ? 'queued' : 'running', progress }
  }
  const result = (job, base) => {
    const [from, to] = job.bars
    const barMs = (60000 / 96) * 4
    const lead = Math.min(LEAD, from - 1)
    const tail = Math.min(LEAD, base.totalBars - to)
    const count = to - from + 1 + lead + tail
    const bars = Array.from({ length: count }, (_, i) => [Math.round(i * barMs), Math.round((i + 1) * barMs)])
    const candidates = ['A', 'B', 'C'].map((label, i) => ({
      id: `c${i + 1}`,
      label,
      preview_url: `${base.origin}/audio/${job.id}_c${i + 1}_mix.wav?ms=${Math.round(count * barMs)}&tone=${1 + i * 0.25}`,
      stems: job.tracks.map((t) => ({ track: t, url: `${base.origin}/audio/${job.id}_c${i + 1}_${t}.wav?ms=${Math.round(count * barMs)}&tone=${1 + i * 0.25}` })),
      timing: { bpm: 96, bars_start_offset_ms: Math.round(lead * barMs), bars },
    }))
    return { job_id: job.id, status: 'succeeded', candidates, qc_fail: false, charged: 3, balance: 117 }
  }
  const terminal = (job, base) => {
    const s = state(job)
    if (s.status === 'succeeded') return ['done', result(job, base)]
    if (s.status === 'failed') return ['failed', { code: 'generation_failed', message: '生成失败，请重试', refunded: 3, balance: 120 }]
    if (s.status === 'canceled') return ['canceled', { refunded: 3, balance: 120 }]
    return null
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x')
    const origin = `http://${req.headers.host}`
    const base = { origin, totalBars: 32 }
    let body = ''
    for await (const c of req) body += c
    requests.push({ method: req.method, path: url.pathname, headers: req.headers, body: body ? JSON.parse(body) : undefined })

    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' })
      return res.end()
    }
    const wavm = url.pathname.match(/^\/audio\//)
    if (wavm) {
      const ms = Number(url.searchParams.get('ms') ?? 5000)
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Access-Control-Allow-Origin': '*' })
      return res.end(wav(ms, 96, Number(url.searchParams.get('tone') ?? 1)))
    }
    if (opts.token && req.headers.authorization !== `Bearer ${opts.token}`) return err(res, 401, 'unauthorized', '登录已过期')
    const json = body ? JSON.parse(body) : {}

    if (req.method === 'POST' && url.pathname === '/v1/intent/parse') {
      const { text, context } = json
      if (text.includes('发布')) return send(res, 200, { kind: 'publish' })
      if (text.includes('不会')) return send(res, 200, { kind: 'nope', text: '暂不支持这个操作', options: [] })
      const mk = (bars, tracks) => ({ op: 'regenerate', scope: { bars, tracks }, intent: { density: 1 } })
      if (!context.selection)
        return send(res, 200, { kind: 'clarify', text: '改哪一段?', options: [{ label: '副歌', op: mk([17, 24], ['drums']) }, { label: '再说一次', say: text }] })
      if (text.includes('Lo-fi')) return send(res, 200, { kind: 'op', op: { op: 'restyle', intent: { style: 'lofi' } }, confidence: '高', estimate: { credits: 20, eta_s: 30 } })
      return send(res, 200, { kind: 'op', op: mk(context.selection.bars, context.selection.tracks), confidence: '高', estimate: { credits: 3, eta_s: 20 } })
    }

    if (req.method === 'POST' && url.pathname === '/v1/jobs') {
      if (limited) {
        limited = false
        return err(res, 429, 'rate_limited', '请求太频繁', { 'Retry-After': '1' })
      }
      const key = req.headers['idempotency-key']
      if (!key) return err(res, 400, 'invalid_op', '缺少 Idempotency-Key')
      if (byKey.has(key)) return send(res, 201, byKey.get(key))
      const op = json.op
      if (!op || !['regenerate', 'restyle'].includes(op.op)) return err(res, 400, 'invalid_op', '不支持的操作')
      const bars = op.scope?.bars ?? [1, 32]
      if (bars[0] < 1 || bars[1] > 32 || bars[0] > bars[1]) return err(res, 400, 'invalid_op', '小节范围超出歌曲长度')
      const id = `j_${++n}`
      const job = {
        id, t0: Date.now(), ms: /slow/.test(op.intent?.hint ?? '') ? jobMs * 20 : jobMs, bars,
        tracks: op.scope?.tracks ?? ['vocal', 'drums', 'bass', 'keys', 'pad'], fail: /fail/.test(op.intent?.hint ?? ''), canceled: false, progress: 0,
      }
      jobs.set(id, job)
      const created = { job_id: id, status: 'queued', estimate: { credits: 3, eta_s: 1 }, frozen_credits: 3, balance: 117, events_url: `/v1/jobs/${id}/events` }
      byKey.set(key, created)
      return send(res, 201, created)
    }

    const m = url.pathname.match(/^\/v1\/jobs\/([^/]+)(\/events)?$/)
    if (m) {
      const job = jobs.get(m[1])
      if (!job) return err(res, 404, 'not_found', '任务不存在')
      if (req.method === 'DELETE') {
        const t = terminal(job, base)
        if (t && t[0] !== 'canceled') return err(res, 409, 'job_finished', '任务已结束')
        job.canceled = true
        return send(res, 200, { status: 'canceled', refunded: 3, balance: 120 })
      }
      if (m[2]) {
        if (sseMode === 'off') return err(res, 404, 'not_found', 'no sse')
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' })
        if (sseMode === 'silent') return void req.on('close', () => res.end())
        let id = 0
        const tick = () => {
          const t = terminal(job, base)
          if (t) {
            res.write(`id: ${++id}\nevent: ${t[0]}\ndata: ${JSON.stringify(t[1])}\n\n`)
            return res.end()
          }
          res.write(`id: ${++id}\nevent: progress\ndata: ${JSON.stringify(state(job))}\n\n`)
          timer = setTimeout(tick, Math.max(10, job.ms / 8))
        }
        let timer = setTimeout(tick, 0)
        req.on('close', () => clearTimeout(timer))
        return
      }
      const t = terminal(job, base)
      if (t?.[0] === 'done') return send(res, 200, t[1])
      if (t?.[0] === 'failed') return send(res, 200, { job_id: job.id, status: 'failed', ...t[1] })
      const s = state(job)
      return send(res, 200, { job_id: job.id, status: s.status, progress: s.progress })
    }
    err(res, 404, 'not_found', '没有这个接口')
  })

  await new Promise((r) => server.listen(opts.port ?? 0, '127.0.0.1', r))
  const port = server.address().port
  return { url: `http://127.0.0.1:${port}`, requests, jobs, close: () => new Promise((r) => (server.closeAllConnections?.(), server.close(r))) }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const api = await createFakeApi({ port: Number(process.argv[2] ?? 8787), jobMs: 3000 })
  console.log('fake api on ' + api.url)
}
