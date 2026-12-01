import { parseIntent, type Intent, type IntentContext } from './intent'
import { CANDIDATE_LABELS, makeCandidateSeeds } from './candidates'
import { cost } from './ops'
import type { Op, Song } from './types'

/**
 * 前端对后端的全部依赖都收在这里。
 * 现在只有下面的 MockBackend;后端接口定下来后,新写一个 HttpBackend 实现 Backend 即可,
 * UI 和 Agent 逻辑不用改。
 */

/** 一个候选的试听数据:后端返回分轨音频,不返回音符 */
export interface Candidate {
  id: string
  label: string
  /** 低码率混合预览(手机只拉这个),带有效期的签名 URL */
  preview_url?: string
  /** 每轨一个 URL,展开多轨或桌面端才拉 */
  stems?: { track: string; url: string }[]
  /** 小节对齐的时间信息,用于按小节循环和 A/B 同位置切换 */
  timing?: { bpm: number; bars_start_offset_ms: number; bars: [startMs: number, endMs: number][] }
  /** 仅 mock 使用:本地合成试听用的种子。接入真实后端后删除 */
  seed?: number
}

export interface Estimate {
  credits: number
  eta_s: number
}

export interface GenerateRequest {
  op: Op
  /** 发起生成时的版本;后端按它取上下文 */
  base_version: string
  /** 仅 mock 使用:真实后端不需要前端上传整首歌 */
  base?: Song
  /** 防重复提交,重试时复用同一个 */
  idempotencyKey?: string
}

export interface GenerateOptions {
  signal?: AbortSignal
  /** 0..1。真实后端来自 SSE;断线后退化为轮询 */
  onProgress?: (p: number) => void
}

export interface GenerateResult {
  jobId: string
  candidates: Candidate[]
  /** 质检诊断信息。重试和降级由后端内部完成,前端拿到的候选已过质检 */
  qcFail: boolean
  /** 后端结算后的扣费与余额;mock 不返回 */
  charged?: number
  balance?: number
}

export interface PublishResult {
  ok: boolean
  /** 失败原因,展示给用户 */
  message?: string
}

export interface ParseRequest {
  text: string
  /** 后端按会话保存最近几轮、澄清次数和用户记忆;前端不回传历史 */
  session_id: string
  context: IntentContext & {
    bpm?: number
    key?: string
    lyrics?: { bar: number; text: string }[]
    recent_ops?: Op[]
  }
}

/** 操作类解析结果可附带后端给的估价,前端不再自己算 */
export type ParseResult = Intent & { estimate?: Estimate }

export interface Backend {
  /** 把用户的话解析成操作。延迟目标 p50 1.5s / p95 3s;超过 PARSE_TIMEOUT_MS 前端放弃并提示重试 */
  parse(req: ParseRequest, signal?: AbortSignal): Promise<ParseResult>
  /** 生成候选。真实后端:POST /v1/jobs → SSE 进度 → 取消走 DELETE。对调用方只是一个 Promise */
  generate(req: GenerateRequest, opts?: GenerateOptions): Promise<GenerateResult>
  /** 把某个版本发布出去 */
  publish(version: string, signal?: AbortSignal): Promise<PublishResult>
}

export const PARSE_TIMEOUT_MS = 8000

export interface MockOptions {
  /** 乘在所有延迟上,测试里设 0 */
  latencyScale?: number
  rand?: () => number
  /** 质检失败概率 */
  qcFailRate?: number
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('aborted', 'AbortError'))
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(t)
      reject(new DOMException('aborted', 'AbortError'))
    })
  })

/** 离线演示用的假后端,行为和原型一致 */
export class MockBackend implements Backend {
  constructor(private opts: MockOptions = {}) {}
  private scale = () => this.opts.latencyScale ?? 1

  async parse(req: ParseRequest): Promise<ParseResult> {
    const r = parseIntent(req.text, req.context)
    return r.kind === 'op' ? { ...r, estimate: { credits: cost({ ...r.op, source: 'chat', parent: '' } as Op), eta_s: 2 } } : r
  }

  async generate(req: GenerateRequest, opts: GenerateOptions = {}): Promise<GenerateResult> {
    const total = (req.op.op === 'restyle' ? 2200 : 1400) * this.scale()
    const steps = 4
    for (let i = 1; i <= steps; i++) {
      await wait(total / steps, opts.signal)
      opts.onProgress?.(i / steps)
    }
    const rand = this.opts.rand ?? Math.random
    const labels = CANDIDATE_LABELS
    const candidates = makeCandidateSeeds(rand).map((seed, i) => ({ id: `c${i + 1}`, label: labels[i]!, seed }))
    return { jobId: 'mock-job', candidates, qcFail: rand() < (this.opts.qcFailRate ?? 0.45) }
  }

  async publish(_version: string, signal?: AbortSignal): Promise<PublishResult> {
    await wait(300 * this.scale(), signal)
    return { ok: true, message: '演示环境不会真正发布。' }
  }
}
